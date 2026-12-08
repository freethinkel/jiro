# Jiro

A fast, local-first Jira client for the web, meant for jiro.freethinkel.dev. It works with Jira Cloud (email and API token) and Jira Server/Data Center (personal access token).

## How it works

- **State.** The app's logic is in nanostores (`src/lib/store.ts`) with no Svelte in it, and components read the stores as `$issues`, `$me` and so on.
- **Local-first.** Issues, view results and custom views live in IndexedDB. A page renders from it at once, and Jira syncs in the background: when the app loads, when you open a view or an issue, when you return to the tab, and every minute.
- **Delta sync.** A view's sync first asks Jira only for keys and `updated` times, then fetches in full just the issues that changed. A quiet sync is one small request.
- **Optimistic writes.** A status change, comment or title edit shows at once. If Jira refuses it, the change is rolled back and a toast explains why.
- **Offline.** The service worker caches the app shell, so the app opens with no network and shows the cache.
- **Backend.** One SvelteKit endpoint, `/api/jira/*`, forwards to `<site>/rest/*` with the session's credentials. Browsers can't call Jira directly because Jira doesn't allow CORS. The credentials are kept in an httpOnly, same-site cookie.

- **Fields.** An opened issue loads all its fields. Which show is decided per project and issue type, with no list of names: only fields on Jira's edit screen (`editmeta`), and of those the ones the last 60 days' issues fill (a 200-issue sample, kept as counts, re-learned hourly). A value every issue shares hides under More; an empty field most issues fill shows empty. See `src/lib/fields.ts`.

## Keys

⌘K palette (issues from the cache, then Jira's text search; views; actions) · J/K or ↓/↑ move · Enter opens · Space quick look · Esc back · S status · ⌘. copy link · O open in Jira · G L / G B (or 1 / 2) list or board · / search

## Develop

```sh
bun install
bun run dev      # http://localhost:5173
bun test         # delta sync, rollback, Jira JSON parsing
bun run check    # types (run it before build: wrangler types reads the build output)
bun run build
```

## Deploy (Cloudflare Workers)

```sh
bunx wrangler deploy
```

Then add `jiro.freethinkel.dev` as a custom domain of the `jiro` Worker. A Server/DC instance has to be reachable from the internet, because a Worker can't reach a VPN.

## Known limits

- A view stops at 1000 issues.
- On Server/DC, descriptions and comments render a common subset of wiki markup (`src/lib/wiki.ts`); panels, colours, images and macros show as text.
- Changes made offline are not queued; they fail with a toast.
