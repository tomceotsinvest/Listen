import { route } from '../lib/util.js';
import { createStudy, listStudies, deleteStudy } from '../lib/study.js';

export default route(async ({ req, body }) => {
  if (req.method === 'POST' && body.action === 'delete') return deleteStudy(String(body.id || ''));
  if (req.method === 'POST') return createStudy(String(body.name || '').slice(0, 120));
  return { studies: await listStudies() };
});
