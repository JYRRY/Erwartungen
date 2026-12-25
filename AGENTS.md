# AGENTS.md

Orientation for AI coding assistants (and humans) working in this project.
This file is auto-loaded by Claude Code, Cursor, and similar tools — keep it short
and true. For the full SDK reference (db, Bot API, fetch, tasks), see
[docs/tgcloud-sdk.md](docs/tgcloud-sdk.md).

## This project: JYRY ERWARTUNGEN

- Student screens exist in Arabic (`tgcloud/lib/texts.js`, default) and German (`lib/texts-de.js`); both
  files need the same keys, and code reads them through `u.t` / `textsFor(student)`. Admin screens are
  Arabic only (`lib/admin.js`). The date box (`webapp/index.html`) takes `?lang=de`.
- The repository is **public**: never commit tokens, student data or the admin's id. The admin is
  detected at runtime as the owner of the JYRY GROUP channel and stored in `kv`.
- The DB has no transactions: order writes so a repeat is harmless and let one conditional
  `UPDATE … WHERE status = …` decide (see `lib/store.js`).
- The runtime has no npm packages, and `Intl`/`crypto`/`TextEncoder` are not documented as available:
  `lib/bytes.js` and `lib/dates.js` avoid them on purpose.
- **Live on Telegram Serverless** as `app9159415561`. Pushing to GitHub does not deploy: run
  `npx tgcloud push`, and `npx tgcloud migrate --safe` first when `schema.js` gains something.
  In a Claude cloud session the token is injected by the proxy: prefix the CLI with
  `NODE_USE_ENV_PROXY=1 TGCLOUD_TOKEN=app9159415561:proxy-injected`.
- **A run is killed after 3 s of wall time** (measured, undocumented), with no error to the user. A DB
  write takes ~10 ms and an API call ~50-150 ms: batch rows with `json_each`, send in parallel
  (`sendBatch`), and move longer work into chained tasks.
- Send every message through `send`/`edit`/`sendFile` in `lib/tg.js`: `lib/format.js` fixes the direction of
  each line and swaps plain emoji for Telegram custom emoji (needs the owner's Premium; falls back to plain).
  Write texts with normal emoji. A new emoji needs an id in `lib/emoji.js` (a test checks this). Start a line
  with `\u200E`/`\u200F` only for a sentence in the other language.
- The bot works in private chats only. In the discussion group it just answers an @mention, in German, with
  links to the private chat (`lib/group.js`); it must ignore the channel's own auto-forwarded posts.
- Numbers shown to the admin for requests and inquiries are positions (1, 2, 3 …) computed on the fly and shift
  after a deletion. Buttons must carry the internal `id`, never the shown number.
- Inquiries (`/frage`): never tell the asking student that another student confirmed the date. Only the
  admin sees that (`/inquiries`). The bot must not claim to publish predictions; the channel does.
- `exams.confirmed_at` is null for dates the admin added (`/add`) and set once a student's proof is approved or the
  admin confirms it (`/confirm`, `admin_confirmed` = unix time). Both can confirm; `mark` (`lib/marks.js`) says who was first in words; never encode it in emoji order, which can flip. `gapsAround` finds unconfirmed dates before a confirmed one.
- A request for a date we do not have yet can be confirmed or only added as unconfirmed (`au:`); the latter never changes the
  request or notifies the student, so it can still be confirmed later.
- Finishing an exam asks two questions; "no experience yet" sets `exams.awaiting_at`, and the 2 pm task then asks only
  the second question every day until it is answered.
- Students send their exam experience to the admin's private chat; the bot must not collect it. `lib/experiences.js` is
  the admin's own notebook, keyed by branch + date so it survives deleting an exam.
- Every admin command must be explained in `ADMIN_HELP` (`lib/texts.js`); a test enforces it.
- goethe.de refuses automated requests (403). Do not scrape it or work around the refusal. The owner sends
  screenshots instead. Reading rules from the owner: only **B2**; only the exam date (left side); ignore "Buchbar ab",
  "Online-Anmeldefrist" and "Buchungsfrist abgelaufen"; for a range ("26.01. – 28.01.2027") take the **first** day
  (writing), a single date covers all modules. Skip past dates. If anything is unclear, ask; never guess a date.
  He will not pay for an AI API: read the images in the chat session, then run
  `npx tgcloud run tasks/propose '{ dates: [["2027-02-16", "السعودية", "الرياض"]] }'`. The bot skips dates already registered
  and asks him about each other date separately; nothing is added before he agrees. Do not insert such dates directly.
- Waiting on `fetch` counts towards the 3 s limit, so a slow API must be used asynchronously (submit, then poll in a task).
- Run `npm test` before every push.
- Work directly on `main`; the owner does not want feature branches.

## What this project is

A **Telegram Mini App bot** running on Telegram's serverless platform. You write
JavaScript modules (database schema, shared library code, update handlers,
Mini App endpoints, background tasks); the
platform runs them in a V8 isolate. The `tgcloud` CLI syncs this local project
with the bot's cloud environment — think `wrangler`/`vercel` + `drizzle-kit`.

There is no server to run locally and no `node_modules` to import from at runtime:
the only things available inside a module are the platform SDK and other modules
in this project.

## Layout

Everything the platform runs lives in the **`tgcloud/`** folder. The rest of the
project root is yours (a mini-app front-end, config, docs).

| Path                  | What it is                                                        |
|-----------------------|-------------------------------------------------------------------|
| `tgcloud/schema.js`   | Database schema — tables as **named exports**. One file.          |
| `tgcloud/lib/`        | Shared modules. Subdirectories allowed (`lib/internal/util.js`).  |
| `tgcloud/handlers/`   | Update handlers, **one level only**. Names match Telegram Bot API update types (`message`, `callback_query`, …). |
| `tgcloud/endpoints/`  | Functions the Mini App calls (`POST /api/<name>`), **one level only**. |
| `tgcloud/tasks/`      | Background tasks, **one level only**. Run when code calls `tasks.enqueue('<name>', …)` or a schedule fires. |
| `tgcloud.jsonc`       | Project config. `"static"` names the build folder hosted as the Mini App; `"schedules"` runs tasks on cron. |
| `docs/`               | Reference docs (this project's, for you). Not deployed.           |
| `.tgcloud/`           | CLI state (credentials, snapshot, cached layout). **Never edit or read from here** — it's gitignored machine state. |

Only `.js` files under `tgcloud/` (`schema.js`, `lib/`, `handlers/`, `endpoints/`, `tasks/`) are deployed
as code, plus — when `tgcloud.jsonc` declares them — the schedules and the
front-end's build folder as the Mini App's static files. Everything else (Markdown, config, `.tgcloud/`, the
front-end's sources) is local-only. Module names are relative to `tgcloud/`: the
file `tgcloud/handlers/message.js` is the module `handlers/message`.

## Mini App front-end

If the project root holds a front-end (Vite, React, Vue, …), its **build output**
is deployed next to the bot and served as the Mini App at
`https://app<app_id>.tgcloud.ai/` — `push` prints the exact URL.

- `tgcloud.jsonc` → `{ "static": { "source": "dist" } }` — `source` names the
  build folder; the other keys of the `static` object are the serving config
  (e.g. `"spa": true` serves `index.html` for unknown extension-less paths —
  client-side routing; `immutable`, `headers`, `redirects`). `tgcloud init` writes
  the file when it recognizes the front-end; after that it's a normal project
  file. JSON with comments and trailing commas (a project may use a strict-JSON
  `tgcloud.json` instead — never both). `"static": "dist"` is accepted as a
  shorthand for `{ "source": "dist" }`.
  `"static": false` removes the deployed site on the next push.
- **Build before you push.** `push` uploads the folder as it is on disk; it never
  runs the build. `npm run deploy` (build + push) is the safe default.
- The front-end is ordinary browser code with npm packages — none of the
  `tgcloud/` module rules apply to it, and `tgcloud/` modules can't import it.
  It talks to the bot's code only through **endpoints** (below).
- The site is served from the host root, so the bundler's default `base` (`/`)
  is right. Don't add `X-Frame-Options` or a restrictive `frame-ancestors`:
  Telegram Web opens Mini Apps in an iframe.

## Endpoints — the Mini App's server side

`tgcloud/endpoints/<name>.js` is called by the Mini App as `POST /api/<name>` on
the same host as the static site. Use it for anything the front-end can't do
itself: the database, the Bot API, secrets.

- `export default async function (input, ctx)` — `input` is the JSON body (an
  object); the return value goes back as JSON.
- `ctx.initData` is the Mini App's init data **verified by the platform** (same
  shape as `Telegram.WebApp.initDataUnsafe`): `ctx.initData.user` is the caller.
  There is no `ctx.user`. Invalid init data → `401`, the endpoint never runs.
- Refuse with `throw new EndpointError('Out of stock', { code: 'OUT_OF_STOCK' })`
  (`import { EndpointError } from 'sdk'`) → `400`, the Mini App gets
  `description` + `parameters`. Any other exception → generic `500`; never
  rely on its message reaching the client.
- Front-end call: `Telegram.WebApp.Serverless.call('<name>', input, (err, result) => …)`
  from the official `telegram-web-app.js` — it sends the init data; `err` has
  `message` (description), `type` (`'ENDPOINT_ERROR'` for your `EndpointError`)
  and `parameters`. Don't hand-roll `fetch` + init data.
- Names: letters, digits, `_`, not starting with a digit (`getProfile`).
  Scaffold with `npx tgcloud add endpoints/<name>`; test with
  `npx tgcloud run endpoints/<name> '{}' --ctx '{ initData: { user: { id: 1 } } }'`.

## Tasks — background work, delays, cron

`tgcloud/tasks/<name>.js` runs in the background, outside any update or Mini App
call. **There are no timers in the runtime (`setTimeout` does not exist)** — "do
it later" is always a task. Full reference: [docs/tgcloud-sdk.md](docs/tgcloud-sdk.md).

- `export default async function (input, ctx)` — `input` is the JSON object that
  was enqueued; `ctx.task` is `{ name, enqueued_at, run_at }` (unix seconds),
  plus `schedule: { name, time }` when a schedule started it. No user in `ctx`
  — pass ids in `input`. The return value is ignored.
- Enqueue from any module: `await tasks.enqueue('<name>', input, { delay })`
  (`import { tasks } from 'sdk'`). `delay` is in **seconds**; `at` is **unix
  seconds** or a `Date` — never `Date.now()` (milliseconds → `AT_MILLISECONDS`).
  At most 24 h ahead, 10 enqueues per run. A refusal throws `TaskError`
  (`.type`, `.description`, `.parameters`).
- The task must be **deployed** before it can be enqueued (`TASK_NOT_FOUND`
  otherwise) — `push` first.
- **A task runs at most once. No automatic retries** — a task that throws is
  not started again.
- No task id, no cancel, no list. To "cancel", store a marker in the database
  and make the task check it when it starts. To retry or continue a long job,
  the task enqueues itself (`tasks.enqueue(ctx.task.name, { cursor }, { delay })`).
- **Schedules** live in `tgcloud.jsonc`:
  `"schedules": { "<name>": { "task": "<task>", "cron": "0 6 * * *" } }`
  (optional `"input"`: a JSON object, `"enabled": false`). Cron has 5 fields,
  **UTC only**, minimum one minute. The block is the
  **full set**: `push` removes deployed schedules missing from it, `{}` removes
  all, and no block at all leaves the deployed ones alone. Only a full
  `npx tgcloud push` (no file arguments) deploys schedules.
- Scaffold with `npx tgcloud add tasks/<name>`; test with
  `npx tgcloud run tasks/<name> '{ chatId: 1 }'` — it runs the local code at
  once, bypassing the queue (`ctx.task` is empty unless passed via `--ctx`).
  `npx tgcloud tasks` shows the queue and the schedules.

## Module system — the rules that bite

- **Import project modules by relative path WITH the `.js` extension; import
  the SDK by name.** (from `tgcloud/handlers/message.js`:)
  - ✅ `import { users } from '../schema.js'`
  - ✅ `import { addItem } from '../lib/cart.js'`
  - ✅ `import { db, api, fetch } from 'sdk'` / `import { eq, sql } from 'sdk/db'`
  - ❌ `import { users } from '../schema'` → a relative import must end in `.js`
  - ❌ `import x from '../../src/x.js'` → nothing outside `tgcloud/` is reachable
  - A module's *name* is its path inside `tgcloud/` without `.js` (`lib/cart`);
    `tgcloud run` takes it, and `from 'lib/cart'` (no extension) also resolves —
    but write relative imports.
- **No filesystem, no npm packages** at runtime. Only `sdk` (and its submodules
  like `sdk/db`) and your own project modules exist.
- A handler module's `export default` is what the platform invokes, with the
  update's **payload** as the first argument — for `handlers/message` that's the
  `Message` (i.e. `update.message`), for `handlers/callback_query` the
  `CallbackQuery`, and so on. The full `Update` (with `update_id`) is on the
  second argument: `ctx.update`. An endpoint's and a task's `export default`
  get `(input, ctx)` — see *Endpoints* and *Tasks* above.

## Platform SDK (`import … from 'sdk'`)

- **`db`** — the database (query builder + schema DSL). Full API: [docs/tgcloud-sdk.md](docs/tgcloud-sdk.md).
- **`api`** — the Telegram Bot API. `api.<method>({...})` (e.g. `api.sendMessage`,
  `api.getMe`) returns the **unwrapped** result and **throws `BotApiError`** on
  failure (`import { BotApiError } from 'sdk'`; it has `.code`/`.description`/`.parameters`).
- **`fetch`** — outbound HTTP, web-`fetch`-like (`res.status/ok`, `res.json()`,
  `res.text()`, streaming via `for await`, redirects followed).
- **`cache`** / **`kv`** — key-value stores with the same methods (`get`, `set`, `add`,
  `incr`, `compareAndSwap`, …). `cache` is fast and **may lose a value at any
  moment**; `kv` keeps it until deleted. Values are JSON, `ttl` is in seconds.
  A miss is `null`/`false`; a refusal throws `CacheError`/`KvError`.
  Full API: [docs/tgcloud-sdk.md](docs/tgcloud-sdk.md).
- **`EndpointError`** — the one way an endpoint refuses a call (see *Endpoints*).
- **`tasks`** — `tasks.enqueue(name, input?, { delay | at }?)` queues a background
  task; throws **`TaskError`** when refused (see *Tasks*).

## Database — the rules that bite

Full API in [docs/tgcloud-sdk.md](docs/tgcloud-sdk.md). The non-obvious parts:

- **Every DB call is async — always `await`.** `.all()`, `.get()`, `.values()`,
  `.run()`, `db.$count()` and the raw `db.run/all/get` all return Promises.
- **No foreign keys.** `.references()` and `foreignKey()` **throw at declaration**
  — the runtime runs with FKs off, so they'd be silently inert. Enforce integrity
  in application code (delete children before parents, etc.).
- **Drops happen only via `.deprecated('reason')`** on a column/table/index.
  Deleting the declaration does *not* drop anything.
- **Type changes aren't automatic** — do them by hand with `db.run(...)`.

## Deploy & migrate workflow

**Deploying never touches the database.** Schema sync is a separate, explicit step.

The CLI is a local dev-dependency, so run it with `npx tgcloud <command>` (or use
the `npm run` scripts in package.json — e.g. `npm run deploy`):

```
npx tgcloud status     # what changed locally vs the cloud
npx tgcloud push       # deploy modules (and schedules, and the static build) to the cloud
npx tgcloud migrate    # apply tgcloud/schema.js changes to the database (interactive)
npx tgcloud run <module> [args]   # execute a handler, endpoint or task server-side
npx tgcloud pull       # bring the local project in line with the cloud
npx tgcloud login      # link this project to a bot
npx tgcloud webhook    # show the bot's webhook and whether it matches your handlers
npx tgcloud tasks      # show the task queue and the schedules with their next run (UTC)
```

After you change `tgcloud/schema.js`, `push` reports what the DB *would* change but applies
nothing — run `npx tgcloud migrate` to actually apply it.

The platform manages the bot's webhook for you, derived from your deployed
`handlers/*`, and refreshes it on `push`. If it ever drifts — e.g. someone called
`setWebhook` with the raw bot token — `npx tgcloud webhook` shows the mismatch and
`npx tgcloud webhook sync` repairs it.
