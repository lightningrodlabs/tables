import { ProfilesClient } from '@holochain-open-dev/profiles';
import { startHost } from './lib/weave-kit/host';

// The page side of the stub Moss. In Moss the profiles client belongs to the group;
// here the happ's own profiles zome answers.
startHost((client) => ({ profilesClient: new ProfilesClient(client, 'tables') }));
