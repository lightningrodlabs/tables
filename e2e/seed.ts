import { ProfilesStore } from '@holochain-open-dev/profiles';
import { type BoardDelta, type BoardState, type ColumnDef, newFeedKey, type Row } from '../ui/src/board';
import { ColumnType, SumType } from '../ui/src/columnTypes';
import { TablesStore } from '../ui/src/store';

// Runs in the page, through Vite. The Syn packages do not load in Playwright's node, so
// the specs make their tables here, with the UI's own code.
function newStore() {
  const { appletClient, profilesClient } = (window as any).__WEAVE_RENDER_INFO__;
  return new TablesStore(undefined as any, new ProfilesStore(profilesClient), appletClient, 'tables');
}

const column = (id: string, name: string, type = ColumnType.String, sumType = SumType.None, unique = false): ColumnDef =>
  ({ id, name, type, sumType, unique });

export async function makeTable(name: string, animals: string[]) {
  const store = newStore();
  const me = store.myAgentPubKeyB64;
  const row = (animal: string, i: number): Row => ({
    id: `row-${i}`,
    creator: me,
    props: { attachments: [] },
    cells: {
      count: { value: String(i + 1), attachments: [] },
      animal: { value: animal, attachments: [] },
      kind: { value: i % 2 ? 'grazer' : 'hunter', attachments: [] },
      owner: { value: me, attachments: [] },
    },
  });
  const state: Partial<BoardState> = {
    name,
    status: '',
    labelDefs: [],
    columnDefs: [
      column('count', 'Count', ColumnType.Number, SumType.Sum, true),
      column('animal', 'Animal', ColumnType.String, SumType.Count),
      column('kind', 'Kind', ColumnType.Label),
      column('owner', 'Owner', ColumnType.User),
    ],
    props: { bgUrl: '', attachments: [] },
    feed: { [newFeedKey(me)]: { delta: { type: 'create', name }, context: null } },
  };
  const board = await store.boardList.makeBoard(state);
  await board.join();
  const changes: BoardDelta[] = animals.map((animal, i) => ({ type: 'add-row', row: row(animal, i) }));
  changes.push(
    { type: 'add-query', query: { id: 'q1', label: 'Hunters', query: 'kind == "hunter"' } },
    { type: 'add-summary-row', summaryRow: { id: 's1', query: 'kind == "hunter"', queryLabel: 'Hunters', summaryDefs: { count: SumType.Sum } } },
  );
  board.requestChanges(changes);
  await board.commitChanges();
  await board.leave();
}

export async function makeView(name: string) {
  const store = newStore();
  await store.mirrorList.makeMirror({ name, variables: [], raw: '<p>Report</p>', feed: {} });
}

/** Archives the first table with this name, as the table's own menu does. */
export async function archiveTable(name: string) {
  const store = newStore();
  const hash = await findTable(store, name);
  await store.setActiveBoard(hash);
  await store.boardList.archiveBoard(hash);
}

async function findTable(store: TablesStore, name: string) {
  const { toPromise } = await import('@holochain-open-dev/stores');
  for (const [hash, { latestState }] of (await toPromise(store.boardList.allBoards)).entries()) {
    if (latestState.name === name) return hash as Uint8Array;
  }
  throw new Error('no table ' + name);
}
