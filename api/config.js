import { route, openAccess } from '../lib/util.js';

// Public: tells the app whether internal test mode (no sign-in) is on.
export default route(async () => ({ open: openAccess() }), { admin: false });
