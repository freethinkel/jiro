# Jiro

A fast, local-first Jira client for the web, meant for [jiro.freethinkel.dev](https://jiro.freethinkel.dev). It works with Jira Cloud (email and API token) and Jira Server/Data Center (personal access token).

## How it works

- **State.** The app's logic is in nanostores (each feature's `model/` under `src/lib/modules/`) with no Svelte in it, and components read the stores as `$issues`, `$me` and so on.
- **Local-first.** Issues and view results live in SQLite in the browser (OPFS). A page renders from it at once, and Jira syncs in the background: when the app loads, when you open a view or an issue, when you return to the tab, and every minute.
- **Delta sync.** A view's sync first asks Jira only for keys and `updated` times, then fetches in full just the issues that changed. A quiet sync is one small request.
- **Optimistic writes.** A status change, comment, title or property edit shows at once. If Jira refuses it, the change is rolled back and a toast explains why. A status Jira won't set until its transition's screen is filled (Done wants a resolution) asks for those fields in a small form and makes the move again.
- **Offline.** The service worker caches the app shell, so the app opens with no network and shows the cache. A change made with no Jira to reach is queued in that database (the header shows how many are unsent) and sent in order when Jira answers again; one Jira then refuses is dropped with a message. Jira saying "not now" counts as no answer (its rate limit, after which nothing is asked of it until the time it names; a 503 or 504), and a lost session keeps the queue for the next sign-in.
- **Releases.** One row of the sidebar opens the page of the versions of the projects your issues are in: the ones to come by date (red once it has passed), then the last five out, each with how much of it is done. A release opens as a view of the issues it is the fix version of, everyone's.
- **Backend.** One SvelteKit endpoint, `/api/jira/*`, forwards to `<site>/rest/*` with the session's credentials. Browsers can't call Jira directly because Jira doesn't allow CORS. The credentials are kept in an httpOnly, same-site cookie (sealed when `JIRO_SECRET` is set), and pass through the server on every request. The server calls any https host outside its own network (loopback, private and link-local addresses are refused, redirects checked hop by hop), so the proxy can't be pointed at the network it runs in; `JIRO_HOSTS=*.atlassian.net,jira.acme.com` narrows it to a list, which then may name a host inside it; a file it passes on that could run as a page (HTML, SVG) is sandboxed. With `JIRO_READONLY=1` (in `.env`, for developing against a real Jira) it refuses everything but reads and searches.
- **Rank.** On a board whose JQL is `ORDER BY Rank` (Jira's boards are), a card dragged above or below another of its column stays there and Jira ranks it; offline, the move waits in the queue. With a mouse only, and with no ⌘Z: drag it back.
- **Start date and Reviewer.** Found by Jira's English names for them. Where the site calls them otherwise, ⌘K → "Start date field…" or "Reviewer field…" names the field (kept in this browser, per site); the cached issues are then fetched again.
- **Fields.** An opened issue loads all its fields. Which show is decided per project and issue type, with no list of names: only fields on Jira's edit screen (`editmeta`), and of those the ones the last 60 days' issues fill (a 200-issue sample, kept as counts, re-learned hourly). A value every issue shares hides under More; an empty field most issues at the same stage fill shows empty. A field's value is its editor, picked by its schema: choices, people, labels, a date, a number or text. See `src/lib/shared/jira/fields.ts`.
- **Files.** A file pasted or dropped into a description or a comment is attached to the issue and shown in the text (Cloud).

## Keys

⌘K palette (issues from the cache, then Jira's text search; views; actions) · J/K or ↓/↑ move · Enter opens · Space quick look · Esc back · S status · A assignee · P priority · L labels · C new issue · ⌘. copy link · O open in Jira · G L / G B (or 1 / 2) list or board · / search. In the palette: Copy diagnostics and Report a problem (the build, the kind of Jira, the last errors; nothing of Jira's data)

## Develop

```sh
bun install
bun run dev      # http://localhost:5173
bun test         # the logic, with a fake fetch: sync, writes and their rollback, the offline queue, fields, ADF
bun run test:e2e # the app in Chromium (Playwright) against a fake Jira, tests/e2e/jira.ts; it never reaches a real one
bun run check    # types
bun run build
```

The first e2e run needs the browser: `bunx playwright install chromium`. It starts its own dev server on port 5198; Vite allows one dev server per project, so with yours already running point the run at it: `E2E_PORT=5173 bun run test:e2e`.

## Deploy

A push to `main` is live on `jiro.freethinkel.dev` within a minute, the checks (`bun run check`, `bun test`) and a build. It runs on kuzyo, the home server (`../../infra/kuzyo`, `pets/jiro`), in the `pets` container behind the Cloudflare Tunnel: a loop there fetches `main`, builds it with bun (adapter-node) and restarts node on the new build. A failed check or build leaves the last one serving; `ssh kuzyo incus exec pets -- docker logs jiro` says why. Nothing is kept on the server: the Jira tokens live in the browser's cookie. A Server/DC instance has to be reachable from kuzyo.

## Known limits

- A view syncs its first 5000 issues, and 1000 more each time its list is scrolled to the end; a reload starts at 5000 again.
- An expand shows open in the editor; it doesn't fold as in Jira.
- On Server/DC, descriptions and comments render a common subset of wiki markup (`src/lib/shared/jira/wiki.ts`); panels, colours, images and macros show as text.
- Creating an issue and attaching a file need Jira at that moment: they are not queued offline.
- The new issue form sets the create screen's required fields only when they are choices, dates, numbers or text.
- On Server/DC the description is read-only wiki markup, and pasted files are not attached.
