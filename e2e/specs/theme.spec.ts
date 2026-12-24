import { expect, test, type Page } from '@playwright/test';
import { hostFile, seed, startTables } from '../lib/tables';
import { duskDark, mossDark, mossLight } from '../lib/themes';
import type { TestConductor } from '../lib/weave-kit/conductor';
import { lowContrast, textContrast, type ContrastRule } from '../lib/weave-kit/contrast';
import { openTool, setHints } from '../lib/weave-kit/moss-page';

let conductor: TestConductor;

test.beforeAll(async ({ browser }) => {
  conductor = await startTables();
  const page = await browser.newPage();
  await openTool(page, conductor, { hostFile });
  await seed(page, 'makeTable', 'Savanna', ['Zebra', 'Lion', 'Giraffe']);
  await seed(page, 'makeTable', 'Old herd', ['Aurochs']);
  await seed(page, 'makeView', 'Report');
  await seed(page, 'archiveTable', 'Old herd');
  await page.close();
});

test.afterAll(async () => {
  await conductor?.stop();
});

const card = (page: Page, name: string) => page.locator('.board-card', { hasText: name });

/** What theme.ts put on the root, and what the page paints with it. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const token = (name: string) => root.style.getPropertyValue(name);
    return {
      dark: root.classList.contains('sl-theme-dark'),
      surface: token('--sl-color-neutral-0'),
      text: token('--sl-color-neutral-900'),
      accent: token('--sl-color-primary-600'),
      background: getComputedStyle(root).backgroundColor,
      color: getComputedStyle(document.body).color,
    };
  });

const LIGHT = { dark: false, surface: '#ffffff', text: '#151a11', accent: '#7461eb', background: 'rgb(255, 255, 255)', color: 'rgb(21, 26, 17)' };
const DARK = { dark: true, surface: '#1c251e', text: '#e0eed5', accent: '#9d90f7', background: 'rgb(28, 37, 30)', color: 'rgb(224, 238, 213)' };

test('the tool follows the Moss theme, also when it changes in an open page', async ({ page }) => {
  const { errors } = await openTool(page, conductor, { hostFile, hints: mossLight });
  await expect(card(page, 'Savanna')).toBeVisible();
  expect(await drawn(page)).toEqual(LIGHT);

  await setHints(page, mossDark);
  expect(await drawn(page)).toEqual(DARK);
  await setHints(page, duskDark);
  expect(await drawn(page)).toMatchObject({ dark: true, surface: duskDark.theme.colors.surface, accent: duskDark.theme.colors.accent });
  await setHints(page, mossLight);
  expect(await drawn(page)).toEqual(LIGHT);
  expect(errors).toEqual([]);
});

test('a Moss that opens dark gives a dark tool', async ({ page }) => {
  await openTool(page, conductor, { hostFile, hints: mossDark });
  await expect(card(page, 'Savanna')).toBeVisible();
  expect(await drawn(page)).toEqual(DARK);
});

test('without hints the tool keeps the light Shoelace look', async ({ page }) => {
  await openTool(page, conductor, { hostFile });
  await expect(card(page, 'Savanna')).toBeVisible();
  expect(await drawn(page)).toEqual({ dark: false, surface: '', text: '', accent: '', background: 'rgb(255, 255, 255)', color: 'rgb(24, 24, 27)' });
  expect(await page.evaluate(() => Array.from(document.documentElement.style).filter((n) => /^--(sl|tables)-/.test(n)))).toEqual([]);
});

for (const [scheme, hints] of [['light', mossLight], ['dark', mossDark], ['no-theme', undefined]] as const) {
  test(`all text is legible: ${scheme}`, async ({ page }) => {
    /** Saves a screenshot and measures the text. `shows` makes sure that the view is really on the screen. */
    const legible = async (view: string, shows: string[], rule: ContrastRule = {}) => {
      const seen = () => textContrast(page, rule.within).then((all) => all.map((t) => t.text));
      await expect.poll(seen, view).toEqual(expect.arrayContaining(shows));
      const low = await lowContrast(page, rule);
      await page.screenshot({ path: test.info().outputPath(`${view}.png`) });
      expect.soft(low, `text below 3:1 in ${view}`).toEqual([]);
    };

    await openTool(page, conductor, { hostFile, hints });
    await expect(card(page, 'Savanna')).toBeVisible();
    await page.getByLabel('Show Archive?').check();
    await legible('main-list', ['New', 'Savanna', 'Report', 'Show Archive?', 'Old herd']);

    await page.getByPlaceholder('Search').fill('savanna');
    await legible('search-results', ['Tables', 'Savanna'], { within: '.search' });
    await page.getByPlaceholder('Search').fill('');

    await page.getByTitle('Create New').click();
    await page.locator('.preset-select').selectOption({ index: 1 });
    await legible('create-new', ['Table', 'View', 'Create from Template'], { within: '.modal-content' });
    await page.locator('.choice-btn', { hasText: 'View' }).click();
    await legible('new-view', ['New View', 'Enter view title'], {
      within: 'sl-dialog',
      allow: [{ match: (t) => t.disabled && t.text === 'Create View', reason: 'Shoelace fades a disabled button. It is off until the view has a title.' }],
    });
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.getByTitle('About and settings').click();
    await legible('about-and-settings', ['Import from json', 'New table From'], { within: 'sl-dialog' });
    await page.keyboard.press('Escape');

    await card(page, 'Savanna').click();
    await legible('open-table', ['Animal', 'Zebra', 'hunter', 'Alice', 'Add Row', 'No filter']);

    await page.locator('.query-button-select').click();
    await expect(page.locator('.data-row')).toHaveCount(2);
    await legible('filter-on', ['Hunters'], { within: '.selected-query' });
    await page.locator('.query-button-select').click();

    await page.getByRole('button', { name: '+ filter' }).click();
    await page.getByRole('button', { name: '+ Rule' }).click();
    await page.getByRole('button', { name: '+ Group' }).click();
    await page.locator('.rule-value').fill('2');
    await legible('query-builder', ['Filter name', 'AND', '+ Rule', '+ Group', 'Count', '=', '2', 'Cancel', 'Save']);
    await page.locator('.query-button', { hasText: 'Cancel' }).click();

    await page.getByTitle('Row Details').first().click();
    await legible('row-details', ['Created by:', 'Alice', 'Zebra'], { within: 'sl-drawer' });
    await page.getByTitle('Close this record').click();

    await page.locator('sl-button.settings').click();
    await legible('table-menu', ['Settings', 'Archive'], { within: 'sl-menu' });
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await legible('table-settings', ['Edit Table', 'Savanna', 'Cancel', 'Save'], { within: 'sl-dialog' });
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.getByText('Add Summary Row').click();
    await legible('summary-rows', ['Add summary rows', 'Hunters'], { within: '.modal-content' });
  });
}
