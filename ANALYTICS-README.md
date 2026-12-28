# عدّاد الزيارات — handoff (read this first)

Three files from the analytics task:

- `analytics.js` — the whole counter. Zero dependencies, no third party, writes
  into `data/analytics/` on the same volume as `db.json`.
- `apply-analytics.py` — installer. Idempotent, asserts on every anchor, and
  stops without writing if an anchor moved.
- this file.

## Apply it

From the site root (the folder with `server.js`):

    python3 apply-analytics.py --root /workspace/deploy
    node --check server.js && node --check public/js/app.js
    # then deploy as usual

It does exactly five things:

1. copies `analytics.js` next to `server.js`
2. `server.js`: adds `const analytics = require('./analytics')({ dataDir: DATA });`
   after the `DB_FILE` constant, and
   `if (analytics.handle(req, res, pathname, method, parsed)) return;`
   right after `const method = req.method;` inside the `createServer` callback
3. `robots.txt` (inline in `server.js` or `public/robots.txt`): adds `Disallow: /s-`
4. `public/js/app.js`: a small beacon on `hashchange` (in-app tab navigation only,
   so a page load is never counted twice) plus a corrected privacy policy
   (the old text claimed we store IP addresses; we do not)
5. `public/sw.js`: bumps the cache version so clients take the new `app.js`

Nothing else in the app changes. The hook returns `false` for every request it
does not own, so routing is untouched.

## Rules for every later deploy

- Keep `analytics.js` and the two lines in `server.js` in the repo. If they are
  dropped, the counter stops and the stats page 404s into the SPA shell.
- Do not set `STATS_PATH`. The stats page lives at `/s-7c4f1a9e2b60`; if that
  changes I have to redo the password and the vault entry.
- Do not add that path to the sitemap, do not link it from any page, and do not
  log it.
- `data/analytics/` must stay on the persistent volume next to `db.json`
  (about 10 KB per active day; pruned to 400 days on boot).

## What it counts

Server-side, on every GET that returns a page: page views, unique visitors,
which page, which file was downloaded, referrer host. A visitor is a first-party
cookie (`msv`); with cookies blocked, an IP is hashed with a salt that changes
daily and is kept only for that day. No IP address, no personal data is stored,
nothing is sent anywhere. Bots and crawlers are filtered out; a request with
`DNT: 1` or `Sec-GPC: 1` is not counted at all.

## Verify after deploy (30 seconds)

    curl -s -o /dev/null -w '%{http_code}\n' https://<host>/s-7c4f1a9e2b60   # 200 = login form
    curl -s -X POST -H 'Content-Type: application/json' -d '{"p":"/#/top"}' \
         -o /dev/null -w '%{http_code}\n' https://<host>/api/pv                # 204
    curl -s https://<host>/robots.txt | grep 'Disallow: /s-'                   # present
    curl -s https://<host>/sw.js | head -1                                     # bumped version

Then tell me it is live. I take the password, the screenshots and the vault
entry from there — do not set a password on that page yourself.
