// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.

/**
 * Runs in the page before the tool's code, through Playwright's `addInitScript`.
 * It puts the globals in place that Moss gives a tool, so the tool's own
 * `isWeaveContext()` and `WeaveClient.connect()` work without Moss:
 *
 * - `__WEAVE_API__`: every call is recorded in `__WEAVE_CALLS__` and answered from `cfg.answers`.
 * - `__WEAVE_UI_HINTS__`, the `--weave-color-*` properties and the theme attributes.
 * - `__WEAVE_RENDER_INFO__`: set by the host module (`cfg.hostUrl`), which holds the real app client.
 *
 * This function is sent to the page as text, so it must not use anything from outside its body.
 */
export function stubMossInit(cfg: any) {
  // An init script also runs in each iframe of the page, for example the empty one that
  // Svelte's `bind:clientWidth` adds. Only the tool's own window is a Moss window.
  if (window.top !== window) return;
  const w = window as any;
  w.__WEAVE_TEST__ = cfg;
  w.__WEAVE_CALLS__ = [];
  w.__MOSS_VERSION__ = cfg.mossVersion ?? '0.16.0';

  const call = (name: string, args: unknown[]) => {
    w.__WEAVE_CALLS__.push({ name, args });
    if (/(^|\.)on[A-Z]/.test(name)) return () => {};
    const answer = cfg.answers?.[name];
    return Promise.resolve(answer);
  };
  const api = (prefix: string): any =>
    new Proxy(
      {},
      {
        get(_target, prop) {
          if (typeof prop !== 'string' || prop === 'then') return undefined;
          if (prop === 'assets' || prop === 'localModels') return api(prefix + prop + '.');
          return (...args: unknown[]) => call(prefix + prop, args);
        },
      },
    );
  w.__WEAVE_API__ = api('');

  const paint = (hints: any) => {
    const root = document.documentElement;
    if (!root) return;
    for (const name of Array.from(root.style)) {
      if (name.startsWith('--weave-color-')) root.style.removeProperty(name);
    }
    for (const [role, value] of Object.entries(hints?.theme?.colors ?? {})) {
      root.style.setProperty('--weave-color-' + role, String(value));
    }
    if (hints?.colorScheme) root.setAttribute('data-weave-color-scheme', hints.colorScheme);
    else root.removeAttribute('data-weave-color-scheme');
    if (hints?.theme?.id) root.setAttribute('data-weave-theme', hints.theme.id);
    else root.removeAttribute('data-weave-theme');
  };
  if (cfg.hints) {
    w.__WEAVE_UI_HINTS__ = cfg.hints;
    if (document.documentElement) paint(cfg.hints);
    document.addEventListener('DOMContentLoaded', () => paint(w.__WEAVE_UI_HINTS__));
  }
  /** What Moss does when the person changes the theme. */
  w.__WEAVE_TEST_SET_HINTS__ = (hints: any) => {
    const before = w.__WEAVE_UI_HINTS__ ?? {};
    const changed = Array.from(new Set([...Object.keys(before), ...Object.keys(hints)])).filter(
      (k) => JSON.stringify(before[k]) !== JSON.stringify(hints[k]),
    );
    w.__WEAVE_UI_HINTS__ = hints;
    paint(hints);
    window.dispatchEvent(new CustomEvent('ui-hints-change', { detail: { hints, changed } }));
  };

  w.__WEAVE_HOST_ERROR__ = undefined;
  import(cfg.hostUrl).catch((e) => {
    w.__WEAVE_HOST_ERROR__ = String(e?.stack ?? e);
    console.error('weave test host failed', e);
  });
}
