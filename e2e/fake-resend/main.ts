// Run with plain `node` (Node 24 strips types), so imports keep their `.ts` extension.
import { FAKE_RESEND_PORT } from '../support/env.ts';

import { createFakeResend } from './server.ts';

createFakeResend().listen(FAKE_RESEND_PORT, '127.0.0.1', () => {
  console.log(`[fake-resend] listening on http://127.0.0.1:${FAKE_RESEND_PORT}`);
});
