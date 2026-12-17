import { type AppClient, type EntryHash, LazyHoloHashMap } from '@holochain/client';
import { type AsyncReadable, alwaysSubscribed, asyncDerived, joinAsync, pipe, sliceAndJoin, toPromise } from '@holochain-open-dev/stores';
import type { EntryRecord } from '@holochain-open-dev/utils';
import { type Commit, SynClient, SynStore, WorkspaceStore } from '@holochain-syn/core';
import { BoardType } from './boardList';
import { MirrorType } from './mirrorList';
import type { TablesStore } from './store';
import type { SearchableItem } from './tableSearch';

const ZOME_NAME = 'syn'

/** Where Moss search reads tables and views: active and archived, the set the in-app search shows. */
export interface ItemSource {
    allItems(): Promise<Array<SearchableItem<EntryHash>>>
}

/** The time of a tip commit in milliseconds. EntryRecord converts it from microseconds. */
function tipTime(tip: EntryRecord<Commit> | undefined): number | undefined {
    return tip?.action?.header?.timestamp
}

async function readTip(workspace: { tip: AsyncReadable<EntryRecord<Commit> | undefined> }): Promise<number | undefined> {
    try {
        return tipTime(await toPromise(workspace.tip))
    } catch (e) {
        console.warn('Could not read the tip of a document', e)
        return undefined
    }
}

/** The store of the main view in this window, and its role. */
let main: { store: TablesStore, roleName: string } | undefined

/** Called by the main view, so search reuses the tables and views it has loaded. */
export function setMainStore(store: TablesStore | undefined, roleName = '') {
    main = store ? { store, roleName } : undefined
}

function mainSource(store: TablesStore): ItemSource {
    return {
        async allItems() {
            const [tables, views] = await toPromise(joinAsync([store.boardList.allBoards, store.mirrorList.allMirrors]))
            const items: Array<Promise<SearchableItem<EntryHash>>> = []
            for (const [hash, { board, latestState }] of tables.entries()) {
                if (latestState) items.push(readTip(board.workspace).then(t => ({ hash, assetType: 'Table', state: latestState, tipTime: t })))
            }
            for (const [hash, { mirror, latestState }] of views.entries()) {
                if (latestState) items.push(readTip(mirror.workspace).then(t => ({ hash, assetType: 'View', state: latestState, tipTime: t })))
            }
            return Promise.all(items)
        },
    }
}

/** A source of its own, for a window without the main view. Its documents stay loaded between searches. */
function ownSource(appletClient: AppClient, roleName: string): ItemSource {
    const synStore = new SynStore(new SynClient(appletClient, roleName, ZOME_NAME), true)
    const tagged = (active: string, archived: string) => alwaysSubscribed(asyncDerived(
        joinAsync([synStore.documentsByTag.get(active), synStore.documentsByTag.get(archived)]),
        ([a, b]) => [...Array.from(a.keys()), ...Array.from(b.keys())] as EntryHash[]))
    const tableHashes = tagged(BoardType.active, BoardType.archived)
    const viewHashes = tagged(MirrorType.active, MirrorType.archived)
    const documents = new LazyHoloHashMap<EntryHash, AsyncReadable<[any, EntryRecord<Commit> | undefined]>>(documentHash => {
        const docStore = synStore.documents.get(documentHash)
        return alwaysSubscribed(pipe(docStore.allWorkspaces, workspaces => {
            const workspace = new WorkspaceStore<any, any>(docStore, Array.from(workspaces.keys())[0])
            return joinAsync([workspace.latestState, workspace.tip])
        }))
    })
    return {
        async allItems() {
            const [tHashes, vHashes] = await Promise.all([toPromise(tableHashes), toPromise(viewHashes)])
            const [tables, views] = await Promise.all([
                toPromise(sliceAndJoin(documents, tHashes, { errors: 'filter_out' })),
                toPromise(sliceAndJoin(documents, vHashes, { errors: 'filter_out' })),
            ])
            const items: Array<SearchableItem<EntryHash>> = []
            for (const [hash, [state, tip]] of tables.entries()) {
                if (state) items.push({ hash, assetType: 'Table', state, tipTime: tipTime(tip) })
            }
            for (const [hash, [state, tip]] of views.entries()) {
                if (state) items.push({ hash, assetType: 'View', state, tipTime: tipTime(tip) })
            }
            return items
        },
    }
}

const ownSources = new WeakMap<AppClient, Map<string, ItemSource>>()

/** The item source for `roleName`: the main view's when there is one. */
export function itemSource(appletClient: AppClient, roleName: string): ItemSource {
    if (main && main.roleName === roleName) return mainSource(main.store)
    let byRole = ownSources.get(appletClient)
    if (!byRole) {
        byRole = new Map()
        ownSources.set(appletClient, byRole)
    }
    let source = byRole.get(roleName)
    if (!source) {
        source = ownSource(appletClient, roleName)
        byRole.set(roleName, source)
    }
    return source
}
