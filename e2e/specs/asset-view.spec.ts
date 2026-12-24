import { expect, test } from '@playwright/test';
import { hostFile, seed, startTables } from '../lib/tables';
import { mossDark } from '../lib/themes';
import type { TestConductor } from '../lib/weave-kit/conductor';
import { lowContrast } from '../lib/weave-kit/contrast';
import { mossCalls, openTool, searchAssets } from '../lib/weave-kit/moss-page';

const recordInfo = { roleName: 'tables', integrityZomeName: 'syn_integrity', entryType: 'document' };

let conductor: TestConductor;

test.beforeAll(async () => {
  conductor = await startTables();
});

test.afterAll(async () => {
  await conductor?.stop();
});

test('a search hit opens as an asset view of that table', async ({ page, context }) => {
  // The main view, as Moss opens it.
  const main = await openTool(page, conductor, { hostFile });
  await seed(page, 'makeTable', 'Savanna', ['Zebra', 'Lion']);
  await seed(page, 'makeTable', 'Farm', ['Cow']);
  await expect(page.locator('.board-card', { hasText: 'Savanna' })).toBeVisible();
  await expect(page.locator('.board-card', { hasText: 'Farm' })).toBeVisible();

  // Moss searches through the applet services that the tool registered.
  const hits = await searchAssets(page, 'zebra');
  expect(hits.map((h) => h.name)).toEqual(['Savanna: Table']);
  expect(hits[0].matches).toMatchObject([{ match: 'Zebra', label: 'Animal' }]);
  expect(Math.abs(Date.now() - hits[0].lastModified!)).toBeLessThan(120_000);

  // Moss opens the hit's WAL in a new frame.
  const asset = await context.newPage();
  const opened = await openTool(asset, conductor, { hostFile, view: { type: 'asset', wal: hits[0].wal, recordInfo } });
  // Only that table, without the list.
  await expect(asset.locator('.data-cell', { hasText: 'Zebra' })).toBeVisible();
  await expect(asset.locator('.data-cell', { hasText: 'Lion' })).toBeVisible();
  await expect(asset.locator('.board-card')).toHaveCount(0);
  await expect(asset.getByText('Cow')).toHaveCount(0);
  await asset.screenshot({ path: test.info().outputPath('asset-view.png') });

  // A column summary from the pocket shows one number, also on a dark theme.
  const summary = await context.newPage();
  const summaryContext = { assetType: 'Column Summary', columnId: 'animal', query: 'true', sumType: 2 };
  await openTool(summary, conductor, { hostFile, hints: mossDark, view: { type: 'asset', wal: { ...hits[0].wal, context: summaryContext }, recordInfo } });
  await expect(summary.getByTitle('Column: Animal')).toHaveText('2');
  expect(await lowContrast(summary)).toEqual([]);

  expect(main.errors).toEqual([]);
  expect(opened.errors).toEqual([]);
  expect(await mossCalls(asset)).not.toContain('openAppletMain');
});
