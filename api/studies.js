import { route } from '../lib/util.js';
import { createStudy, listStudies } from '../lib/study.js';

export default route(async ({ req, body }) => {
  if (req.method === 'POST') return createStudy(String(body.name || '').slice(0, 120));
  return { studies: await listStudies() };
});
