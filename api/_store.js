/* Storage behind the leaderboard.
 *
 * Uses Upstash Redis over its REST API when UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN are set — REST suits serverless, because there
 * is no connection to pool and nothing to keep warm between invocations.
 *
 * With no credentials it falls back to a module-level Map. That survives
 * only as long as one warm function instance, so it is for `vercel dev`
 * and nothing else; `configured` reports which mode is live so the API can
 * say so honestly rather than pretending scores were saved.
 */

const URL_BASE = process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';

export const configured = Boolean(URL_BASE && TOKEN);

const memory = new Map(); // run -> Map(id -> {name, score, tiers, at})

async function redis(...args) {
  const path = args.map((a) => encodeURIComponent(String(a))).join('/');
  const res = await fetch(`${URL_BASE.replace(/\/$/, '')}/${path}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!res.ok) throw new Error(`upstash ${res.status}: ${await res.text()}`);
  const body = await res.json();
  return body.result;
}

const keyFor = (run) => `ntc:run:${run}`;
const metaFor = (run) => `ntc:meta:${run}`;

/** Record a score, keeping only each player's best for that run. */
export async function submit(run, id, name, score, tiers) {
  const entry = { name, score, tiers, at: Date.now() };

  if (!configured) {
    const board = memory.get(run) || new Map();
    const prev = board.get(id);
    if (!prev || score > prev.score) board.set(id, entry);
    memory.set(run, board);
    return rankOf(await readAll(run), id);
  }

  // GT keeps a player's existing best if this run was worse.
  await redis('ZADD', keyFor(run), 'GT', 'CH', score, id);
  await redis('HSET', metaFor(run), id, JSON.stringify(entry));
  return rankOf(await readAll(run), id);
}

async function readAll(run) {
  if (!configured) {
    const board = memory.get(run) || new Map();
    return [...board.entries()]
      .map(([id, e]) => ({ id, ...e }))
      .sort((a, b) => b.score - a.score || a.at - b.at);
  }

  const flat = await redis('ZRANGE', keyFor(run), 0, 199, 'REV', 'WITHSCORES');
  if (!Array.isArray(flat) || !flat.length) return [];

  const ids = [];
  for (let i = 0; i < flat.length; i += 2) ids.push(flat[i]);

  const metas = ids.length ? await redis('HMGET', metaFor(run), ...ids) : [];
  return ids.map((id, i) => {
    let meta = {};
    try {
      meta = JSON.parse(metas[i] || '{}');
    } catch {
      meta = {};
    }
    return {
      id,
      name: meta.name || 'anonymous',
      score: Number(flat[i * 2 + 1]) || 0,
      tiers: meta.tiers || '',
      at: meta.at || 0,
    };
  });
}

function rankOf(rows, id) {
  const i = rows.findIndex((r) => r.id === id);
  return { rank: i < 0 ? null : i + 1, of: rows.length };
}

/** Top `limit` scores for a run, plus the total number of players. */
export async function top(run, limit = 25) {
  const rows = await readAll(run);
  return {
    top: rows.slice(0, limit).map(({ id, ...rest }) => rest),
    count: rows.length,
  };
}

/** Where one player sits, without needing the whole board client-side. */
export async function placeOf(run, id) {
  return rankOf(await readAll(run), id);
}
