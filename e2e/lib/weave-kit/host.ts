// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import { AppWebsocket, setSigningCredentials, type AppClient } from '@holochain/client';

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export interface HostParts {
  /** The profiles client that Moss gives the tool. */
  profilesClient?: unknown;
}

/**
 * Runs in the page. Connects the real app client and gives the tool the render info
 * that Moss gives it. The tool's `e2e/host.ts` calls this with the parts that only
 * the tool can build, for example its profiles client.
 */
export async function startHost(parts: (client: AppClient) => Promise<HostParts> | HostParts = () => ({})) {
  const w = window as any;
  const cfg = w.__WEAVE_TEST__;
  for (const c of cfg.credentials) {
    setSigningCredentials([bytes(c.dnaHash), bytes(c.agent)], {
      capSecret: bytes(c.capSecret),
      keyPair: { privateKey: bytes(c.privateKey), publicKey: bytes(c.publicKey) } as any,
      signingKey: bytes(c.signingKey),
    });
  }
  const client = await AppWebsocket.connect({
    url: new URL(`ws://localhost:${cfg.appPort}`),
    token: cfg.token,
    defaultTimeout: 60_000,
  });
  const { profilesClient } = await parts(client);
  const peerStatusStore = { subscribe: (run: (v: unknown) => void) => (run({}), () => {}) };
  const appletHash = bytes(cfg.appletHash);

  let view: any = { type: 'main' };
  if (cfg.view.type === 'asset') {
    const wal: any = { hrl: [bytes(cfg.view.wal.hrl[0]), bytes(cfg.view.wal.hrl[1])] };
    if (cfg.view.wal.context !== undefined) wal.context = cfg.view.wal.context;
    view = { type: 'asset', wal, recordInfo: cfg.view.recordInfo };
  } else if (cfg.view.type !== 'main') {
    throw new Error('weave test host: the view type ' + cfg.view.type + ' is not supported yet');
  }
  w.__WEAVE_RENDER_INFO__ = {
    type: 'applet-view',
    view,
    appletClient: client,
    profilesClient,
    peerStatusStore,
    appletHash,
    groupProfiles: [{ name: 'Test group', icon_src: '' }],
    groupHash: null,
  };
  window.dispatchEvent(new CustomEvent('applet-iframe-ready'));
}
