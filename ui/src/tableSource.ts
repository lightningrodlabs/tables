import { type AppClient, type EntryHash, LazyHoloHashMap } from '@holochain/client';
import { type AsyncReadable, alwaysSubscribed, asyncDerived, joinAsync, pipe, sliceAndJoin, toPromise } from '@holochain-open-dev/stores';
import type { EntryRecord } from '@holochain-open-dev/utils';
import { type DocumentStore, SynClient, SynStore, WorkspaceStore } from '@holochain-syn/core';
import { BoardType } from './boardList';
import { MirrorType } from './mirrorList';
import type { TablesStore } from './store';
import type { SearchableItem } from './tableSearch';

const ZOME_NAME = 'syn'

/** Where Moss search reads tables and views: active and archived, the set the in-app search shows. */
export interface ItemSource {
    allItems(): Promise<Array<SearchableItem<EntryHash>>>
}

/**
 * The record of a document's last save: the tip commit, or the document itself for a
 * new table or view, which has no commit until someone changes it.
 */
function lastSave(document: DocumentStore<any, any>, workspace: WorkspaceStore<any, any>): AsyncReadable<EntryRecord<unknown>> {
    return pipe(workspace.tip, (tip): any => tip ?? document.record)
}

/** The time of a record in milliseconds. EntryRecord converts it from microseconds. */
function saveTime(save: EntryRecord<unknown> | undefined): number | undefined {
    return save?.action?.header?.timestamp
}

async function readSaveTime(item: { document: DocumentStore<any, any>, workspace: WorkspaceStore<any, any> }): Promise<number | undefined> {
    try {
        return saveTime(await toPromise(lastSave(item.document, item.workspace)))
    } catch (e) {
        console.warn('Could not read the last save of a document', e)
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
                if (latestState) items.push(readSaveTime(board).then(t => ({ hash, assetType: 'Table', state: latestState, tipTime: t })))
            }
            for (const [hash, { mirror, latestState }] of views.entries()) {
                if (latestState) items.push(readSaveTime(mirror).then(t => ({ hash, assetType: 'View', state: latestState, tipTime: t })))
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
    const documents = new LazyHoloHashMap<EntryHash, AsyncReadable<[any, EntryRecord<unknown>]>>(documentHash => {
        const docStore = synStore.documents.get(documentHash)
        return alwaysSubscribed(pipe(docStore.allWorkspaces, workspaces => {
            const workspace = new WorkspaceStore<any, any>(docStore, Array.from(workspaces.keys())[0])
            return joinAsync([workspace.latestState, lastSave(docStore, workspace)])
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
            for (const [hash, [state, save]] of tables.entries()) {
                if (state) items.push({ hash, assetType: 'Table', state, tipTime: saveTime(save) })
            }
            for (const [hash, [state, save]] of views.entries()) {
                if (state) items.push({ hash, assetType: 'View', state, tipTime: saveTime(save) })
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
