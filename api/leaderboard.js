/* GET  /api/leaderboard?run=12[&id=…]  -> { run, top: [...], count, you? }
 * POST /api/leaderboard                -> { ok, rank, of, stored }
 *        body: { run, id, name, score, tiers }
 *
 * On what this does and does not prove: the browser sends the score, so a
 * determined player can send any number they like. The checks below reject
 * impossible submissions — a score has to be a sum of real tier values over
 * at most seven prompts, and has to match the tier breakdown sent with it —
 * which stops casual nonsense. It is not proof of play. The only way to get
 * that is to run the round server-side: deal the prompts from the server,
 * keep the answer list there, and score submissions against it. The bank
 * already lives in this repo, so that path is open if the board ever starts
 * to matter. Until then, treat it as a friendly scoreboard.
 */

import { submit, top, placeOf, configured } from './_store.js';

const TIER_POINTS = { league: 10, interleague: 25, state: 40, worlds: 60, davinci: 100, offseason: 45 };
const ROUND = 7;
const MAX_SCORE = ROUND * 100;

const clean = (s, max) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max);

function badRequest(res, why) {
  res.status(400).json({ error: why });
}

/** A score is only plausible if the tiers sent actually add up to it. */
function tiersAddUp(tiers, score) {
  if (!Array.isArray(tiers)) return false;
  if (tiers.length > ROUND) return false;
  let sum = 0;
  for (const t of tiers) {
    if (t === null || t === '' || t === 'miss') continue;
    if (!(t in TIER_POINTS)) return false;
    sum += TIER_POINTS[t];
  }
  return sum === score;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  try {
    if (req.method === 'GET') {
      const run = Number(req.query.run);
      if (!Number.isInteger(run) || run < 1 || run > 1e6) return badRequest(res, 'run must be a positive integer');
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
      const board = await top(run, limit);
      const id = clean(req.query.id, 64);
      const you = id ? await placeOf(run, id) : undefined;
      return res.status(200).json({ run, ...board, you, persistent: configured });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const run = Number(body.run);
      const score = Number(body.score);
      const id = clean(body.id, 64);
      const name = clean(body.name, 16) || 'anonymous';

      if (!Number.isInteger(run) || run < 1 || run > 1e6) return badRequest(res, 'run must be a positive integer');
      if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE)
        return badRequest(res, `score must be an integer between 0 and ${MAX_SCORE}`);
      if (!id) return badRequest(res, 'id is required');
      if (!tiersAddUp(body.tiers, score))
        return badRequest(res, 'tiers do not add up to that score');

      const place = await submit(run, id, name, score, (body.tiers || []).join(','));
      return res.status(200).json({ ok: true, ...place, stored: configured });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (err) {
    console.error('leaderboard error', err);
    return res.status(500).json({ error: 'leaderboard unavailable' });
  }
}
