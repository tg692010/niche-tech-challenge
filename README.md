# Niche Tech Challenge

A daily FTC naming game. Seven prompts, fifteen seconds each; the more
obscure your answer, the further the robot drops — from a home shop down to
the Da Vinci field.

The whole game is one static page plus a CSV. The API directory is optional:
without it the game plays exactly the same and the leaderboard simply never
appears.

```
public/index.html   the entire game — markup, styles, logic
public/bank.csv     133 questions, 31,741 answers, one row per question
api/leaderboard.js  GET and POST for the daily board
api/_store.js       Upstash Redis adapter, with an in-memory dev fallback
```

## Running it

Any static server will do, because the game needs nothing but the two files
in `public/`:

```bash
npx serve public
```

To exercise the leaderboard too, use the Vercel CLI, which serves `public/`
and runs `api/` together:

```bash
npm i -g vercel
vercel dev
```

## Deploying

1. Push this repository to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new). No build step and
   no framework preset — Vercel serves `public/` and turns each file in
   `api/` into a function on its own.
3. For a leaderboard that survives, create a free Upstash Redis database and
   add its two REST values under **Settings → Environment Variables**:

   ```
   UPSTASH_REDIS_REST_URL
   UPSTASH_REDIS_REST_TOKEN
   ```

   Redeploy. Without them the API still answers, but it keeps scores in
   memory on a single warm instance, so they disappear on the next cold
   start. The API reports which mode it is in (`persistent` in the GET
   response) and the page passes that on rather than implying scores are
   safe.

## Editing the question bank

`public/bank.csv` is one row per question, with the answers for each rarity
joined by `||`:

```
id,question,description,category,league,interleague,state,worlds,davinci,offseason
```

Two ways to change it:

- **In the page.** The admin console (the hamburger, or *admin* on the front
  page) unlocks with the password and lets you drag answers between
  rarities, add new ones, and copy the whole CSV back out. Those edits live
  in the browser's local storage, so they are yours alone until you paste
  the CSV back into this file and commit it.
- **In the file.** Edit `public/bank.csv` directly and push. Every visitor
  gets it on next load.

The admin password is checked in the browser against a SHA-256 hash in
`index.html`. That keeps players from idly retiering your bank; it is not
security, because the check runs on the client and anyone reading the source
can get past it. If the bank ever needs real protection, move editing behind
an API route and an environment-variable secret.

## Daily runs and the archive

Run numbers count from `EPOCH` in `index.html` (currently 15 December 2026 =
run 1). Each run seeds a deterministic shuffle, so every player gets the same
seven prompts on a given day and any past run can be rebuilt exactly. Change
`EPOCH` and every run number shifts with it — including the ones already on
the leaderboard, so pick it before launch rather than after.

## On leaderboard scores

The browser sends the score, so a determined player can send whatever they
like. `api/leaderboard.js` rejects what is impossible — a score has to be a
sum of real tier values across at most seven prompts, and has to match the
tier breakdown sent alongside it — which stops casual nonsense but proves
nothing about play.

Making it trustworthy means moving the round server-side: deal the prompts
from the server, keep the answer list there, and score submissions against
it. The bank is already in the repo, so that path is open. Until then the
page says plainly that the board is friendly rather than official.

## Ideas this is set up for

- **Server-dealt rounds**, as above — the honest fix for scoring.
- **Per-prompt stats.** Every submission carries its tier breakdown, so
  `api/` can already answer "what did people actually say for prompt 3".
- **Themed packs on their own boards** — the key in `_store.js` is just
  `ntc:run:<n>`; a pack board only needs a different key prefix.
- **Real accounts.** The page identifies players by a random id in local
  storage. Swapping that for an OAuth provider needs a backend to verify
  tokens, which this repo now has room for.
