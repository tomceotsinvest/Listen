import { route, httpError, clip, now } from '../lib/util.js';
import { loadStudy, saveStudy, deriveStatus } from '../lib/study.js';

// Step 4: sign-off. Approval is tied to a guide version. Any later edit voids it.
export default route(async ({ req, body }) => {
  const s = await loadStudy(body.id);
  if (!s.guide) throw httpError(400, 'There is no guide to approve');
  if (s.delivery?.published) throw httpError(409, 'The study is already live and can\'t be unapproved');

  if (req.method === 'DELETE') {
    s.approval = null;
  } else {
    const name = clip(body.name, 120).trim();
    if (!name) throw httpError(400, 'Type your name to sign off');
    if (body.version !== s.guide.version) throw httpError(409, 'The guide changed since you opened it. Reload and review again.');
    s.approval = { name, at: now(), version: s.guide.version };
  }
  s.status = deriveStatus(s);
  return saveStudy(s);
});
