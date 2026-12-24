// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import type { Page } from '@playwright/test';

/** One piece of visible text and how well it stands out from what is painted behind it. */
export interface TextContrast {
  text: string;
  /** Where the text is: tags, ids and classes, from the body down through shadow roots. */
  path: string;
  /** `text`, the `value` of a form control, or its `placeholder`. */
  kind: 'text' | 'value' | 'placeholder';
  /** The text belongs to a disabled control. */
  disabled: boolean;
  /** The WCAG contrast ratio, 1 to 21. Over a gradient, the worst one. */
  ratio: number;
  /** The colors on the screen, with transparency and opacity worked in. */
  color: string;
  background: string;
}

export interface ContrastRule {
  /** The smallest ratio that passes. WCAG AA asks 3 for large text and 4.5 for the rest. */
  min?: number;
  /** Measure only inside these elements, for example an open dialog. The default is the whole page. */
  within?: string;
  /** Text that may stay below `min`, each with the reason. */
  allow?: { match: (t: TextContrast) => boolean; reason: string }[];
}

/**
 * Measures all text that is on the screen now. It goes through open shadow roots, blends
 * transparent colors and `opacity` over the ancestors' backgrounds, and skips text that is
 * hidden, clipped, off the screen or behind another element.
 *
 * It does not see text on an image or a canvas, text in an iframe, `filter`, or a
 * background that comes from an element that is not an ancestor.
 */
export async function textContrast(page: Page, within?: string): Promise<TextContrast[]> {
  // Let transitions end, or the colors are half way. An endless animation does not hold it up.
  await page.evaluate(async () => {
    // document.getAnimations() leaves out shadow roots, where Shoelace animates its dialogs.
    const all = (root: Document | ShadowRoot): Animation[] => [
      ...root.getAnimations(),
      ...Array.from(root.querySelectorAll('*')).flatMap((e) => (e.shadowRoot ? all(e.shadowRoot) : [])),
    ];
    const moving = () => all(document).some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity);
    // A dialog can start its fade a moment after it opens, so ask for a quiet spell.
    for (let quiet = 0, tries = 0; quiet < 4 && tries < 200; tries++) {
      quiet = moving() ? 0 : quiet + 1;
      await new Promise((done) => setTimeout(done, 50));
    }
  });
  return page.evaluate((scope) => {
    type Color = [number, number, number, number];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const seen = new Map<string, Color>();
    const parse = (css: string): Color => {
      let c = seen.get(css);
      if (c) return c;
      const rgb = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(css);
      if (rgb) c = [+rgb[1], +rgb[2], +rgb[3], rgb[4] === undefined ? 1 : +rgb[4]];
      else {
        // Any other color space: let the browser convert it.
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        c = [d[0], d[1], d[2], d[3] / 255];
      }
      seen.set(css, c);
      return c;
    };
    const mix = (top: Color, bottom: Color, a: number): Color => [
      top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1,
    ];
    const luminance = (c: Color) => {
      const [r, g, b] = [c[0], c[1], c[2]].map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratioOf = (a: Color, b: Color) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const show = (c: Color) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

    /** The parent on the screen: through slots and shadow roots. */
    const parentOf = (el: Element): Element | null =>
      el.assignedSlot ?? el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null);
    const chainOf = (el: Element) => {
      const chain: Element[] = [];
      for (let e: Element | null = el; e; e = parentOf(e)) chain.unshift(e);
      return chain;
    };

    /** The colors of the text and of what is behind it, once for each stop of a gradient. */
    const paint = (chain: Element[], i: number, backdrop: Color, color: Color): [Color, Color][] => {
      if (i === chain.length) return [[mix(color, backdrop, color[3]), backdrop]];
      const style = getComputedStyle(chain[i]);
      const fill = parse(style.backgroundColor);
      const base = mix(fill, backdrop, fill[3]);
      const stops = style.backgroundImage.includes('gradient(')
        ? (style.backgroundImage.match(/(?:rgba?|color|oklch|oklab|lab|lch)\([^()]*\)/g) ?? []).map(parse)
        : [];
      const layers = stops.length > 0 ? stops.map((s) => mix(s, base, s[3])) : [base];
      const opacity = Number(style.opacity);
      return layers
        .flatMap((layer) => paint(chain, i + 1, layer, color))
        .map(([t, b]) => [mix(t, backdrop, opacity), mix(b, backdrop, opacity)]);
    };

    const deepest = (x: number, y: number) => {
      let el = document.elementFromPoint(x, y);
      while (el?.shadowRoot) {
        const inner = el.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === el) break;
        el = inner;
      }
      return el;
    };
    /** Whether some of `rect` is on the screen and not under another element. */
    const onScreen = (el: Element, chain: Element[], rect: DOMRect) => {
      let [left, top, right, bottom] = [Math.max(rect.left, 0), Math.max(rect.top, 0), Math.min(rect.right, innerWidth), Math.min(rect.bottom, innerHeight)];
      // An ancestor clips the text, unless the text sits in a positioned box that is laid out outside of it.
      let position = 'static';
      for (const a of [...chain].reverse()) {
        const style = getComputedStyle(a);
        const outside = position === 'fixed' || (position === 'absolute' && style.position === 'static');
        if (!outside) position = style.position;
        if (outside || (style.overflowX === 'visible' && style.overflowY === 'visible')) continue;
        const box = a.getBoundingClientRect();
        [left, top, right, bottom] = [Math.max(left, box.left), Math.max(top, box.top), Math.min(right, box.right), Math.min(bottom, box.bottom)];
      }
      if (right - left < 2 || bottom - top < 2) return false;
      return [0.5, 0.1, 0.9].some((f) => {
        const hit = deepest(left + (right - left) * f, (top + bottom) / 2);
        return !!hit && (chain.includes(hit) || chainOf(hit).includes(el));
      });
    };

    const label = (el: Element) => {
      const cls = Array.from(el.classList).filter((c) => !/^(svelte|s)-/.test(c));
      return el.localName + (el.id ? '#' + el.id : '') + cls.map((c) => '.' + c).join('');
    };
    const found: any[] = [];
    const add = (el: Element, text: string, rects: DOMRect[], css: string, kind: string) => {
      // An emoji has colors of its own.
      if (!/[^\s\p{Extended_Pictographic}\uFE0F\u200D]/u.test(text)) return;
      const chain = chainOf(el);
      if (scope && !chain.some((a) => a.matches(scope))) return;
      // A slot has no box of its own, so checkVisibility() calls it hidden. Ask the nearest element with a box.
      const boxed = [...chain].reverse().find((a) => getComputedStyle(a).display !== 'contents');
      if (!boxed?.checkVisibility() || getComputedStyle(el).visibility !== 'visible') return;
      if (chain.some((a) => Number(getComputedStyle(a).opacity) === 0)) return;
      if (!rects.some((r) => onScreen(el, chain, r))) return;
      const page: Color = getComputedStyle(document.documentElement).colorScheme === 'dark' ? [18, 18, 18, 1] : [255, 255, 255, 1];
      const [ratio, t, b] = paint(chain, 0, page, parse(css))
        .map(([t, b]) => [ratioOf(t, b), t, b] as const)
        .sort((x, y) => x[0] - y[0])[0];
      found.push({
        text: text.trim().replace(/\s+/g, ' ').slice(0, 60),
        path: chain.slice(2).map(label).join(' > '),
        kind,
        disabled: chain.some((a) => a.matches(':disabled, [disabled], [aria-disabled="true"]')),
        ratio: Math.round(ratio * 100) / 100,
        color: show(t),
        background: show(b),
      });
    };

    const visit = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        // Text that is a direct child of a custom element is drawn in the slot, in the slot's color.
        const el = (node as Text).assignedSlot ?? node.parentElement ?? ((node.getRootNode() as ShadowRoot).host as Element | undefined);
        if (!el || !node.textContent?.trim() || /^(style|script|option|textarea)$/.test(el.localName)) return;
        const range = document.createRange();
        range.selectNodeContents(node);
        add(el, node.textContent, Array.from(range.getClientRects()), getComputedStyle(el).color, 'text');
        return;
      }
      if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
        const typed = node instanceof HTMLTextAreaElement || !/^(checkbox|radio|range|color|file|hidden|image)$/.test(node.type);
        const box = [node.getBoundingClientRect()];
        if (typed && node.value) add(node, node.value, box, getComputedStyle(node).color, 'value');
        else if (typed && node.placeholder) add(node, node.placeholder, box, getComputedStyle(node, '::placeholder').color, 'placeholder');
      } else if (node instanceof HTMLSelectElement) {
        add(node, node.selectedOptions[0]?.text ?? '', [node.getBoundingClientRect()], getComputedStyle(node).color, 'value');
      }
      if (node instanceof Element && node.shadowRoot) node.shadowRoot.childNodes.forEach(visit);
      node.childNodes.forEach(visit);
    };
    visit(document.body);
    return found;
  }, within);
}

/**
 * The visible text that is hard to read, as lines for a test's failure message. Use it as
 * `expect(await lowContrast(page)).toEqual([])`. It throws when it finds no text at all,
 * because then the view did not open or `within` is wrong.
 */
export async function lowContrast(page: Page, rule: ContrastRule = {}): Promise<string[]> {
  const min = rule.min ?? 3;
  const all = await textContrast(page, rule.within);
  if (all.length === 0) throw new Error(`lowContrast: no visible text in ${rule.within ?? 'the page'}`);
  return all
    .filter((t) => t.ratio < min && !rule.allow?.some((a) => a.match(t)))
    .map((t) => `${t.ratio}:1 "${t.text}" (${t.kind}${t.disabled ? ', disabled' : ''}) ${t.color} on ${t.background} at ${t.path}`);
}
