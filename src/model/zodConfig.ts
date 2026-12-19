// Zod builds fast validators with `new Function` when it can, and probes for that once. The host's CSP
// (script-src 'self', public/_headers) forbids it, and the browser reports even the caught probe as a
// violation. Without code generation Zod validates the same way, only a little slower.
import { config } from 'zod';

config({ jitless: true });
