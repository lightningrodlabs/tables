import { afterAll, afterEach, assert, beforeAll, test, vi } from 'vitest';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runScenario } from '@holochain-open-dev/tryorama';
import { ProfilesClient, ProfilesStore } from '@holochain-open-dev/profiles';

import { type Board, type BoardDelta, type BoardState, type ColumnDef, newFeedKey, type Row } from '../../ui/src/board';
import { ColumnType, SumType } from '../../ui/src/columnTypes';
import type { Mirror, MirrorDelta } from '../../ui/src/mirror';
import { TablesStore } from '../../ui/src/store';
import { setMainStore } from '../../ui/src/tableSource';
import { appletServices } from '../../ui/src/we';
import { expectSearchContract } from './weave-test-kit/expect-search-contract';

const happ = resolve(dirname(fileURLToPath(import.meta.url)), '../../workdir/tables.happ');
const ROLE = 'tables';

// The ids here hold no time. The search falls back on the time in a uuid, which
// would hide a loader that reads no time.
const column = (id: string, name: string, type = ColumnType.String): ColumnDef => ({ id, name, type, sumType: SumType.None, unique: false });
const row = (id: string, creator: string, cells: Record<string, string>): Row => ({
  id,
  creator,
  props: { attachments: [] },
  cells: Object.fromEntries(Object.entries(cells).map(([k, value]) => [k, { value, attachments: [] }])),
});

beforeAll(() => {
  // TablesStore keeps what the person has seen in the browser's storage.
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    get length() { return kept.size; },
    key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  });
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => setMainStore(undefined));

// Runs the tool's own Moss search (ui/src/we.ts and its loaders in tableSource.ts) over tables
// and views that a real conductor returns. The unit tests in ui/ give the search hand-built
// states, so they cannot see a loader that reads a wrong field or a time in the wrong unit.
test('Moss search over real tables and views follows the search contract', async () => {
  await runScenario(async (scenario) => {
    const startedAt = Date.now();
    const alice = await scenario.addPlayerWithApp({ appBundleSource: { type: 'path', value: happ } });
    const dnaHash = alice.namedCells.get(ROLE)!.cell_id[0];
    const profiles = new ProfilesStore(new ProfilesClient(alice.appWs, ROLE));
    const storeOn = () => new TablesStore(undefined as any, profiles, alice.appWs as any, ROLE);

    // Tables and views are made and changed as the dialogs, TablePane and MirrorPane do.
    const writer = storeOn();
    const me = writer.myAgentPubKeyB64;
    const makeTable = (name: string, state: Partial<BoardState> = {}) => {
      const feed = { [newFeedKey(me)]: { delta: { type: 'create', name } as BoardDelta, context: null } };
      return writer.boardList.makeBoard({ name, labelDefs: [], columnDefs: [column('id', 'ID', ColumnType.Number)], props: { bgUrl: '', attachments: [] }, status: '', feed, ...state });
    };
    const makeView = (name: string, raw = '<p>nothing</p>') =>
      writer.mirrorList.makeMirror({ name, variables: [], raw, feed: {} });
    const change = async <D>(item: { join(): Promise<void>; requestChanges(d: D[]): void; commitChanges(): Promise<void> }, deltas: D[]) => {
      await item.join();
      item.requestChanges(deltas);
      await item.commitChanges();
    };

    const renamed = await makeTable('Horses');
    // Nobody changes these after they are made.
    const untouched = await makeTable('Zebra plan');
    const untouchedView = await makeView('Zebra view');
    // An imported or copied table brings its old activity along.
    const imported = await makeTable('Zebra import', { feed: { [`${me}.1577836800000`]: { delta: { type: 'create', name: 'x' }, context: null } } });

    const full = await makeTable('Savanna');
    await change<BoardDelta>(full, [
      { type: 'set-column-defs', columnDefs: [
        column('animal', 'Animal'),
        column('count', 'Count', ColumnType.Number),
        column('stripes', 'Zebra stripes'),
        column('owner', 'Owner', ColumnType.User),
        column('asset', 'Asset', ColumnType.WeaveAsset),
      ] },
      { type: 'add-row', row: row('r1', me, { animal: 'a horse', count: '4711', owner: 'zebra-key', asset: 'weave-0.16://zebra' }) },
      { type: 'add-row', row: row('r2', me, { animal: 'a zebra that left' }) },
      { type: 'add-query', query: { id: 'q', label: 'Only zebra', query: 'true' } },
      { type: 'add-summary-row', summaryRow: { id: 's', query: 'true', queryLabel: 'zebra total', summaryDefs: {} } },
      { type: 'set-label-defs', labelDefs: [{ type: 'l', emoji: '*', toolTip: 'zebra label' }] },
    ]);
    await change<BoardDelta>(full, [
      { type: 'set-cell', cellId: { rowId: 'r1', columnId: 'animal' }, value: 'a striped ZEBRA' },
      { type: 'delete-row', id: 'r2' },
    ]);
    const fullView = await makeView('Report', '<h1>All zebra here</h1>');
    await change<MirrorDelta>(fullView, [{ type: 'set-variables', variables: [{ name: 'zebra_table', value: 'weave-0.16://x' }] }]);

    // The in-app search shows archived tables and views, and so does this one.
    const archived = await makeTable('Zebra archive');
    await writer.setActiveBoard(archived.hash);
    await writer.boardList.archiveBoard(archived.hash);
    const archivedView = await makeView('Zebra old view');
    await writer.setActiveMirror(archivedView.hash);
    await writer.mirrorList.archiveMirror(archivedView.hash);

    // The word is only in a cell of a column that is gone, and in a row that is gone.
    const plain = await makeTable('Plain', { columnDefs: [column('kept', 'Kept'), column('gone', 'Gone')] });
    await change<BoardDelta>(plain, [
      { type: 'add-row', row: row('p1', me, { kept: 'a giraffe', gone: 'zebra' }) },
      { type: 'add-row', row: row('p2', me, { kept: 'zebra' }) },
    ]);
    await change<BoardDelta>(plain, [{ type: 'set-column-defs', columnDefs: [column('kept', 'Kept')] }, { type: 'delete-row', id: 'p2' }]);
    const lost = await makeTable('Zebra lost');
    await change<BoardDelta>(lost, [{ type: 'set-name', name: 'Giraffe' }]);
    // The oldest table gets the word in its name last, so it is the most recent hit.
    await change<BoardDelta>(renamed, [{ type: 'set-name', name: 'Zebra renamed' }]);

    const opened: Array<Board | Mirror | undefined> = [
      renamed, full, fullView, plain, lost,
      await writer.boardList.getBoard(archived.hash), await writer.mirrorList.getMirror(archivedView.hash),
    ];
    for (const item of opened) await item?.leave();

    const search = (query: string) =>
      appletServices.searchAssets!(alice.appWs, dnaHash, undefined as any, query, { limit: 10, maxMatchesPerHit: 5 });
    const check = async () => {
      const hits = await expectSearchContract({
        services: appletServices,
        client: alice.appWs,
        query: 'zebra',
        dnaHash,
        startedAt,
        expected: [
          { hash: renamed.hash, name: 'Zebra renamed: Table' },
          { hash: untouched.hash, name: 'Zebra plan: Table' },
          { hash: untouchedView.hash, name: 'Zebra view: View' },
          { hash: imported.hash, name: 'Zebra import: Table' },
          { hash: full.hash, name: 'Savanna: Table', matches: ['zebra'] },
          { hash: fullView.hash, name: 'Report: View', matches: ['zebra'] },
          { hash: archived.hash, name: 'Zebra archive: Table' },
          { hash: archivedView.hash, name: 'Zebra old view: View' },
        ],
        absent: [plain.hash, lost.hash],
        order: [renamed, archivedView, archived, fullView, full, imported, untouchedView, untouched].map((i) => i.hash),
        recordInfoFor: () => ({ roleName: ROLE, integrityZomeName: 'syn_integrity', entryType: 'document' }),
      });
      const labels = (name: string) => hits.find((h) => h.assetInfo.name === name).matches?.map((m: any) => m.label);
      // A cell carries its column's name. Agent keys and asset links are not text.
      assert.deepEqual(labels('Savanna: Table'), ['Animal', 'Column', 'Query', 'Summary', 'Label']);
      assert.deepEqual(labels('Report: View'), ['Variable', 'View source']);
      assert.equal(labels('Zebra renamed: Table'), undefined, 'a name-only hit has no matches');

      const [numbered] = await search('4711');
      assert.deepEqual(numbered.matches, [{ snippet: { before: '', match: '4711', after: '' }, label: 'Count' }]);
    };

    // A window without the main view: the search loads the tables and views itself.
    await check();

    // The main view is open: the search reads its lists.
    const main = storeOn();
    setMainStore(main, ROLE);
    await check();

    // An open table or view is searched with the changes that are not committed yet.
    await main.setActiveBoard(plain.hash);
    const openTable = (await main.boardList.getBoard(plain.hash))!;
    openTable.requestChanges([{ type: 'set-cell', cellId: { rowId: 'p1', columnId: 'kept' }, value: 'a foal' }]);
    assert.deepEqual((await search('foal')).map((h) => h.assetInfo.name), ['Plain: Table']);
    await main.setActiveMirror(fullView.hash);
    const openView = (await main.mirrorList.getMirror(fullView.hash))!;
    openView.requestChanges([{ type: 'set-raw', raw: 'a hyena' }]);
    assert.deepEqual((await search('hyena')).map((h) => h.assetInfo.name), ['Report: View']);
    await openTable.leave();
    await openView.leave();
  });
});
