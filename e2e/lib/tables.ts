import type { Page } from '@playwright/test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startConductor } from './weave-kit/conductor';

const e2e = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const hostFile = resolve(e2e, 'host.ts');

/** One conductor with the tool's happ and a profile. Without a profile the UI shows only its profile form. */
export async function startTables() {
  const conductor = await startConductor(resolve(e2e, '../workdir/tables.happ'));
  await conductor.player.cells[0].callZome({
    zome_name: 'profiles',
    fn_name: 'create_profile',
    payload: { input: { nickname: 'Alice', fields: {} }, local: true },
  });
  return conductor;
}

/** Calls a function of e2e/seed.ts in the page. */
export function seed(page: Page, fn: 'makeTable' | 'makeView' | 'archiveTable', ...args: unknown[]) {
  return page.evaluate(
    async ([url, fn, args]) => {
      const module = await import(url as string);
      await module[fn as string](...(args as unknown[]));
    },
    ['/@fs' + resolve(e2e, 'seed.ts'), fn, args] as const,
  );
}
