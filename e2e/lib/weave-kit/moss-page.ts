// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import type { Page } from '@playwright/test';
import type { TestConductor } from './conductor';
import { stubMossInit } from './stub-moss';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

export type TestView =
  | { type: 'main' }
  | { type: 'asset'; wal: { hrl: [string, string]; context?: unknown }; recordInfo?: unknown };

export interface OpenOptions {
  view?: TestView;
  /** The UI hints that Moss gives the tool: `{ locale, colorScheme, theme }`. */
  hints?: unknown;
  /** Answers for calls to the Moss API, by name, for example `{ 'assets.assetInfo': {...} }`. */
  answers?: Record<string, unknown>;
  /** The absolute path of the tool's `e2e/host.ts`. */
  hostFile: string;
}

/** Opens the tool in the page as Moss opens it, with the given view. */
export async function openTool(page: Page, conductor: TestConductor, options: OpenOptions) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(stubMossInit, {
    ...(await conductor.connection()),
    view: options.view ?? { type: 'main' },
    hints: options.hints,
    answers: options.answers,
    appletHash: b64(Uint8Array.from([132, 33, 36, ...new Array(36).fill(0)])),
    hostUrl: '/@fs' + options.hostFile,
  });
  await page.goto('/');
  // The tool connected: it gave Moss its applet services.
  await page.waitForFunction(() => (window as any).__WEAVE_APPLET_SERVICES__ || (window as any).__WEAVE_HOST_ERROR__);
  const hostError = await page.evaluate(() => (window as any).__WEAVE_HOST_ERROR__);
  if (hostError) throw new Error('weave test host: ' + hostError);
  return { errors };
}

export interface PageHit {
  wal: { hrl: [string, string]; context?: unknown };
  name: string;
  lastModified?: number;
  matchCount?: number;
  matches: { before: string; match: string; after: string; label?: string; timestamp?: number }[];
}

/** Calls the tool's own `searchAssets` in the page, as Moss does. Hashes come back as base64. */
export function searchAssets(page: Page, query: string, options = { limit: 50, maxMatchesPerHit: 5 }): Promise<PageHit[]> {
  return page.evaluate(
    async ([q, o]) => {
      const w = window as any;
      const enc = (u: Uint8Array) => btoa(String.fromCharCode(...u));
      const info = w.__WEAVE_RENDER_INFO__;
      const hits = await w.__WEAVE_APPLET_SERVICES__.searchAssets(info.appletClient, info.appletHash, w.__WEAVE_API__, q, o);
      return hits.map((h: any) => ({
        wal: { hrl: [enc(h.wal.hrl[0]), enc(h.wal.hrl[1])], context: h.wal.context },
        name: h.assetInfo?.name,
        lastModified: h.lastModified,
        matchCount: h.matchCount,
        matches: (h.matches ?? []).map((m: any) => ({ ...m.snippet, label: m.label, timestamp: m.timestamp })),
      }));
    },
    [query, options] as const,
  );
}

/** Changes the theme as Moss does when the person changes it. */
export function setHints(page: Page, hints: unknown) {
  return page.evaluate((h) => (window as any).__WEAVE_TEST_SET_HINTS__(h), hints);
}

/** The names of the Moss API calls that the tool made, in order. */
export function mossCalls(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__WEAVE_CALLS__.map((c: any) => c.name));
}
