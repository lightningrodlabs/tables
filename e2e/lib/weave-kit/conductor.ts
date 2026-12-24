// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import { Scenario, type PlayerApp } from '@holochain-open-dev/tryorama';
import { generateSigningKeyPair } from '@holochain/client';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

export interface TestConductor {
  player: PlayerApp;
  /** What one page needs to connect: a port, a fresh token and signing keys. */
  connection(): Promise<Record<string, unknown>>;
  stop(): Promise<void>;
}

/**
 * Starts one conductor with the happ, through tryorama. The spec writes records with
 * `player.cells[n].callZome`, and a page connects with `connection()`.
 */
export async function startConductor(happPath: string): Promise<TestConductor> {
  const scenario = new Scenario();
  const player = await scenario.addPlayerWithApp({ appBundleSource: { type: 'path', value: happPath } });
  const admin = player.conductor.adminWs();
  const { port } = await admin.attachAppInterface({ allowed_origins: '*' });
  const credentials: Record<string, unknown>[] = [];
  for (const cell of player.cells) {
    const [keyPair, signingKey] = await generateSigningKeyPair();
    const capSecret = await admin.grantSigningKey(cell.cell_id, { type: 'all' } as any, signingKey);
    credentials.push({
      dnaHash: b64(cell.cell_id[0]),
      agent: b64(cell.cell_id[1]),
      capSecret: b64(capSecret),
      privateKey: b64((keyPair as any).privateKey),
      publicKey: b64((keyPair as any).publicKey),
      signingKey: b64(signingKey),
    });
  }
  return {
    player,
    async connection() {
      const { token } = await admin.issueAppAuthenticationToken({ installed_app_id: player.appId });
      return { appPort: port, token: Array.from(token), credentials };
    },
    stop: () => scenario.cleanUp(),
  };
}
