import { describe, expect, it } from 'vitest';
import { v1 as uuidv1 } from 'uuid';
import type { BoardState } from '../src/board';
import { ColumnType, SumType } from '../src/columnTypes';
import type { MirrorState } from '../src/mirror';
import { searchHits, searchItems, type SearchableItem } from '../src/tableSearch';
import { feedTimes, tableLastModified, uuidTime } from '../src/tableTimes';

const NAME = 'n0000000-0000-1000-8000-000000000001';
const NOTE = 'n0000000-0000-1000-8000-000000000002';
const OWNER = 'n0000000-0000-1000-8000-000000000003';

function table(name: string, rows: Array<[string, string]> = [], extra: Partial<BoardState> = {}): BoardState {
  return {
    status: '',
    name,
    rows: rows.map(([a, b], i) => ({
      id: `r${i}`,
      creator: 'me',
      props: { attachments: [] },
      cells: { [NAME]: { value: a, attachments: [] }, [NOTE]: { value: b, attachments: [] }, [OWNER]: { value: 'uhCAkapple', attachments: [] } },
    })),
    queries: [],
    summaryRows: [],
    labelDefs: [],
    columnDefs: [
      { id: NAME, name: 'Name', type: ColumnType.String, sumType: SumType.None, unique: false },
      { id: NOTE, name: 'Notes', type: ColumnType.String, sumType: SumType.None, unique: false },
      { id: OWNER, name: 'Owner', type: ColumnType.User, sumType: SumType.None, unique: false },
    ],
    props: { bgUrl: '', attachments: [] },
    boundTo: [],
    feed: {},
    ...extra,
  };
}

function view(name: string, raw = '', extra: Partial<MirrorState> = {}): MirrorState {
  return { status: '', name, variables: [], raw, props: { bgUrl: '', attachments: [] }, boundTo: [], feed: {}, ...extra };
}

const T = (hash: string, state: BoardState, tipTime?: number): SearchableItem<string> => ({ hash, assetType: 'Table', state, tipTime });
const V = (hash: string, state: MirrorState, tipTime?: number): SearchableItem<string> => ({ hash, assetType: 'View', state, tipTime });

const DNA = new Uint8Array([1, 2, 3]);
const H = (n: number) => new Uint8Array([n]);
const ICONS = { Table: 'table-icon', View: 'view-icon' };

describe('searchItems', () => {
  it('returns nothing for an empty or blank query', () => {
    const items = [T('a', table('Apples'))];
    expect(searchItems(items, '', 5)).toEqual([]);
    expect(searchItems(items, '   ', 5)).toEqual([]);
  });

  it('matches a name only without matches', () => {
    const [hit] = searchHits([{ hash: H(1), assetType: 'Table', state: table('Apple stock'), tipTime: 1000 }], 'apple', { limit: 10, maxMatchesPerHit: 3 }, DNA, ICONS);
    expect(hit.assetInfo).toEqual({ icon_src: 'table-icon', name: 'Apple stock: Table' });
    expect(hit.wal).toEqual({ hrl: [DNA, H(1)], context: { assetType: 'Table' } });
    expect(hit.matches).toBeUndefined();
    expect(hit.matchCount).toBeUndefined();
    expect(hit.lastModified).toBe(1000);
  });

  it('matches cell text with the column name as label', () => {
    const [found] = searchItems([T('a', table('Fruit', [['Banana', 'yellow and sweet']]))], 'SWEET', 5);
    expect(found.inName).toBe(false);
    expect(found.matches).toEqual([{ snippet: { before: 'yellow and ', match: 'sweet', after: '' }, label: 'Notes' }]);
  });

  it('leaves out cells that hold agent keys or links', () => {
    expect(searchItems([T('a', table('Fruit', [['Banana', '']]))], 'uhCAk', 5)).toEqual([]);
  });

  it('matches column names, query labels, summary labels and label names', () => {
    const state = table('Fruit', [], {
      queries: [{ id: 'q', label: 'ripe only', query: {} }],
      summaryRows: [{ id: 's', query: {}, queryLabel: 'ripe totals', summaryDefs: {} }],
      labelDefs: [{ type: 'l', emoji: '*', toolTip: 'ripe' }],
    });
    expect(searchItems([T('a', state)], 'ripe', 5)[0].matches.map((m) => m.label)).toEqual(['Query', 'Summary', 'Label']);
    expect(searchItems([T('a', state)], 'notes', 5)[0].matches.map((m) => m.label)).toEqual(['Column']);
  });

  it('matches view variables and source', () => {
    const state = view('Report', '<h1>{{total}} pears</h1>', { variables: [{ name: 'pearCount', value: '' }] });
    const [found] = searchItems([V('v', state)], 'pear', 5);
    expect(found.assetType).toBe('View');
    expect(found.matches.map((m) => m.label)).toEqual(['Variable', 'View source']);
  });

  it('caps matches at maxMatchesPerHit and sets matchCount', () => {
    const rows: Array<[string, string]> = [['kiwi 1', ''], ['kiwi 2', ''], ['kiwi 3', ''], ['kiwi 4', '']];
    const [hit] = searchHits([{ hash: H(1), assetType: 'Table', state: table('Fruit', rows) }], 'kiwi', { limit: 10, maxMatchesPerHit: 2 }, DNA, ICONS);
    expect(hit.matches).toHaveLength(2);
    expect(hit.matchCount).toBe(4);
    const [all] = searchHits([{ hash: H(1), assetType: 'Table', state: table('Fruit', rows) }], 'kiwi', { limit: 10, maxMatchesPerHit: 10 }, DNA, ICONS);
    expect(all.matches).toHaveLength(4);
    expect(all.matchCount).toBeUndefined();
  });

  it('sorts by lastModified, most recent first, items without a time last', () => {
    const items = [
      T('none', table('plum none')),
      T('old', table('plum old'), 1000),
      V('new', view('plum new'), 3000),
      T('mid', table('x', [['plum', '']]), 2000),
    ];
    expect(searchItems(items, 'plum', 5).map((f) => f.hash)).toEqual(['new', 'mid', 'old', 'none']);
  });

  it('puts name matches first among equal times', () => {
    const items = [T('body', table('x', [['plum', '']]), 1000), T('name', table('plum'), 1000)];
    expect(searchItems(items, 'plum', 5).map((f) => f.hash)).toEqual(['name', 'body']);
  });

  it('cuts to limit after sorting', () => {
    const items = [1, 2, 3, 4].map((n) => ({ hash: H(n), assetType: 'Table' as const, state: table(`plum ${n}`), tipTime: n * 1000 }));
    const hits = searchHits(items, 'plum', { limit: 2, maxMatchesPerHit: 3 }, DNA, ICONS);
    expect(hits.map((h) => h.lastModified)).toEqual([4000, 3000]);
  });

  it('skips items without state', () => {
    expect(searchItems([T('a', undefined as unknown as BoardState)], 'a', 5)).toEqual([]);
  });
});

describe('times', () => {
  it('reads v1 uuid times in milliseconds', () => {
    const before = Date.now();
    const time = uuidTime(uuidv1())!;
    expect(time).toBeGreaterThanOrEqual(before - 1);
    expect(time).toBeLessThanOrEqual(Date.now() + 1);
    expect(uuidTime('not-a-uuid')).toBeUndefined();
  });

  it('reads feed key times', () => {
    expect(feedTimes({ 'uhCAkx.1700000000000': {}, 'uhCAky.1700000005000': {} })).toEqual([1700000000000, 1700000005000]);
  });

  it('uses the newest of tip, feed and row uuid times', () => {
    const rowId = uuidv1();
    const state = table('t', [], { feed: { 'a.5000': {} as any } });
    state.rows = [{ id: rowId, creator: 'me', props: { attachments: [] }, cells: {} }];
    expect(tableLastModified(state, 1000)).toBe(uuidTime(rowId));
    expect(tableLastModified(table('t', [], { feed: { 'a.5000': {} as any } }), 1000)).toBe(5000);
    expect(tableLastModified(table('t'), undefined)).toBeUndefined();
  });
});
