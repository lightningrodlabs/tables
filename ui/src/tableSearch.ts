import { snippetAround } from '@theweave/api';
import type { SearchHit, SearchMatch, SearchOptions } from '@theweave/api';
import type { DnaHash, EntryHash } from '@holochain/client';
import type { BoardState } from './board';
import { ColumnType } from './columnTypes';
import type { MirrorState } from './mirror';
import { tableLastModified, viewLastModified } from './tableTimes';

// Search over tables and views, shared by the in-app search field and Moss's search.

export type AssetType = 'Table' | 'View';

/** A table or view: its hash, its latest state, and the time of its tip commit in milliseconds. */
export type SearchableItem<H> =
  | { hash: H, assetType: 'Table', state: BoardState, tipTime?: number }
  | { hash: H, assetType: 'View', state: MirrorState, tipTime?: number };

export type ItemSearchResult<H> = {
  hash: H,
  assetType: AssetType,
  name: string,
  inName: boolean,
  matches: Array<SearchMatch>,
  matchCount: number,
  lastModified: number | undefined,
};

/** Cells of these types hold agent keys, WAL urls or links to other rows, not text the user typed. */
const NON_TEXT_COLUMNS = new Set<ColumnType>([
  ColumnType.User,
  ColumnType.TableLink,
  ColumnType.WeaveAsset,
  ColumnType.WALEmbed,
]);

/** The user-written texts of an item with their labels, best first. */
function texts(item: SearchableItem<unknown>): Array<[label: string, text: string]> {
  const found: Array<[string, string]> = [];
  if (item.assetType === 'Table') {
    const state = item.state;
    const columns = state.columnDefs ?? [];
    for (const row of state.rows ?? []) {
      for (const def of columns) {
        if (NON_TEXT_COLUMNS.has(def.type)) continue;
        const value = row.cells?.[def.id]?.value;
        if (typeof value === 'string' || typeof value === 'number') found.push([def.name || 'Cell', String(value)]);
      }
    }
    for (const def of columns) found.push(['Column', def.name ?? '']);
    for (const query of state.queries ?? []) found.push(['Query', query.label ?? '']);
    for (const summary of state.summaryRows ?? []) found.push(['Summary', summary.queryLabel ?? '']);
    for (const label of state.labelDefs ?? []) found.push(['Label', label.toolTip ?? '']);
  } else {
    const state = item.state;
    for (const variable of state.variables ?? []) found.push(['Variable', variable.name ?? '']);
    found.push(['View source', state.raw ?? '']);
  }
  return found;
}

// Tables and views whose name or user-written text contains `searchFilter`,
// ignoring case. The most recently changed come first and items without a
// time last; for equal times name matches come first. `matches` holds at most
// `maxMatchesPerHit` entries, `matchCount` counts all of them.
export function searchItems<H>(items: Iterable<SearchableItem<H>>, searchFilter: string, maxMatchesPerHit: number): Array<ItemSearchResult<H>> {
  const searchText = searchFilter.trim().toLowerCase();
  if (!searchText) return [];
  const max = Math.max(0, maxMatchesPerHit);
  const found: Array<{ result: ItemSearchResult<H>, order: number }> = [];
  for (const item of items) {
    if (!item?.state) continue;
    const name = item.state.name ?? '';
    const inName = name.toLowerCase().includes(searchText);
    const matches: Array<SearchMatch> = [];
    let matchCount = 0;
    for (const [label, text] of texts(item)) {
      const snippet = snippetAround(text, searchText);
      if (!snippet) continue;
      matchCount++;
      if (matches.length < max) matches.push({ snippet, label });
    }
    if (!inName && matchCount === 0) continue;
    const lastModified = item.assetType === 'Table'
      ? tableLastModified(item.state, item.tipTime)
      : viewLastModified(item.state, item.tipTime);
    found.push({
      result: { hash: item.hash, assetType: item.assetType, name, inName, matches, matchCount, lastModified },
      order: found.length,
    });
  }
  return found
    .sort((a, b) =>
      (b.result.lastModified ?? 0) - (a.result.lastModified ?? 0)
      || Number(b.result.inName) - Number(a.result.inName)
      || a.order - b.order)
    .map((f) => f.result);
}

/** The Moss name of an item, as getAssetInfo gives it. */
export function assetName(name: string, assetType: AssetType): string {
  return `${name}: ${assetType}`;
}

// The items that match `searchFilter` as Moss search hits, one per item, cut
// to `options.limit` after sorting.
export function searchHits(
  items: Iterable<SearchableItem<EntryHash>>,
  searchFilter: string,
  options: SearchOptions,
  dnaHash: DnaHash,
  icons: Record<AssetType, string>,
): Array<SearchHit> {
  return searchItems(items, searchFilter, options.maxMatchesPerHit)
    .slice(0, Math.max(0, options.limit))
    .map(({ hash, assetType, name, matches, matchCount, lastModified }) => {
      const hit: SearchHit = {
        wal: { hrl: [dnaHash, hash], context: { assetType } },
        assetInfo: { icon_src: icons[assetType], name: assetName(name, assetType) },
      };
      if (matches.length > 0) hit.matches = matches;
      if (matchCount > matches.length) hit.matchCount = matchCount;
      if (lastModified !== undefined) hit.lastModified = lastModified;
      return hit;
    });
}
