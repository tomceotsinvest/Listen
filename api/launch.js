import { route, httpError, now, appUrl, clip } from '../lib/util.js';
import { loadStudy, saveStudy, deriveStatus } from '../lib/study.js';
import * as prolific from '../lib/prolific.js';

const isLocal = (url) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(url);

function approved(s) {
  return Boolean(s.guide && s.approval && s.approval.version === s.guide.version);
}

// Step 6: deliver through Prolific. Two deliberate stages so nothing is paid for by accident:
// 1) create an unpublished draft on Prolific, 2) publish it after an explicit confirmation.
export default route(async ({ req, body, query }) => {
  if (req.method === 'GET') {
    const s = await loadStudy(query.id);
    let remote = null;
    if (s.delivery?.prolificId) {
      try {
        remote = await prolific.getStudy(s.delivery.prolificId);
        if (remote?.status === 'COMPLETED' && s.status !== 'complete') {
          s.status = 'complete';
          await saveStudy(s);
        }
      } catch (e) { remote = { error: e.message }; }
    }
    const minutes = Math.max(1, Math.round(s.guide?.estimated_minutes || 12));
    return {
      delivery: s.delivery, remote, status: s.status, approved: approved(s), mock: prolific.isMock(),
      suggested: { reward: prolific.rewardFor(minutes), places: s.audience?.sampleSize || 30 },
    };
  }

  const s = await loadStudy(body.id);
  if (!approved(s)) throw httpError(400, 'Approve the current version of the guide before delivering it');

  if (body.action === 'draft') {
    if (s.delivery?.prolificId) throw httpError(409, 'A Prolific draft already exists for this study');
    const base = appUrl(req);
    if (!prolific.isMock() && isLocal(base)) {
      throw httpError(400, 'This app is running on localhost, so Prolific participants could not reach it. Deploy it first (see README), then create the draft from the deployed URL.');
    }
    const minutes = Math.max(1, Math.round(s.guide.estimated_minutes || 12));
    const places = Math.max(1, Math.min(2000, Number(body.places) || s.delivery?.places || s.audience?.sampleSize || 30));
    const reward = Math.max(1, Number(body.reward) || s.delivery?.reward || prolific.rewardFor(minutes));
    const { filters, unresolved } = await prolific.resolveFilters(s.audience?.prolific);
    const completionCode = s.delivery?.completionCode || prolific.newCompletionCode();
    const interviewUrl = `${base}/i?study=${s.id}&PROLIFIC_PID={{%PROLIFIC_PID%}}&STUDY_ID={{%STUDY_ID%}}&SESSION_ID={{%SESSION_ID%}}`;

    s.delivery = { ...(s.delivery || {}), places, reward, completionCode, interviewUrl, title: clip(body.title || s.delivery?.title || s.guide.title || s.name, 120) };
    const draft = await prolific.createDraft({ study: s, interviewUrl, filters, completionCode });
    s.delivery = {
      ...s.delivery,
      prolificId: draft.id,
      prolificStatus: draft.status,
      minutes: draft.minutes,
      filters,
      unresolved,
      createdAt: now(),
      published: false,
      mock: Boolean(draft.mock),
    };
    s.status = deriveStatus(s);
    await saveStudy(s);
    return { delivery: s.delivery };
  }

  if (body.action === 'publish') {
    if (!s.delivery?.prolificId) throw httpError(400, 'Create the Prolific draft first');
    if (s.delivery.published) throw httpError(409, 'Already published');
    if (body.confirm !== true) throw httpError(400, 'Confirm that you want to publish and pay participants');
    const out = await prolific.publish(s.delivery.prolificId);
    s.delivery.published = true;
    s.delivery.publishedAt = now();
    s.delivery.prolificStatus = out.status;
    s.status = deriveStatus(s);
    await saveStudy(s);
    return { delivery: s.delivery };
  }

  throw httpError(400, 'Unknown action');
}, { admin: 'strict' });
