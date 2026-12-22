# Open Website Feedback: design

How the tool works and why it's built this way. To set it up, start with the [README](../README.md).

## 1. What it is

Pinned review comments on any website or prototype, like Figma comments on a live page. A reviewer clicks a spot, types a comment, and the pin stays attached to that part of the page. Others reply and resolve. Nobody logs in.

You run it yourself: one small service serves any number of sites, each registered as a project. It runs on your own Vercel account (Vercel Functions and a private Vercel Blob store), or as one Node program on your own server with its files on disk (section 3, "On your own server").

### Design choices

| Topic            | Choice                                                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Base             | A pin overlay (pins, composer, comments list, coordinates, author names) whose anchoring is adapted from Liveblocks' Apache-2.0 comments overlay example. See NOTICE. |
| Borrowing        | Storage-adapter and anchoring ideas from react-pinmark and apostil, after a licence check (section 2). No code copied. |
| Not used         | Liveblocks' AGPL server; page-level comment systems (Remark42, Isso and similar).                                       |
| Backend          | One multi-tenant service: Vercel Functions + **Vercel Blob** (private), or a Node server + files on disk. Each project: a public key and allowed origins. |
| Delivery         | A React package and a script-tag build.                                                                                |
| Identity         | Guest id in localStorage; display name asked once.                                                                     |
| Abuse protection | Origin allowlist, rate limits, plain text, length limits, optional passcode per project.                               |
| Pins             | Anchored to elements, x/y fallback. A pin shows the **author's initials**: the first letters of the first and last words of the name ("Ana Silva" → AS). Once someone replies, it also shows how many comments the thread has (section 8). Tab goes through pins oldest first. A pin's accessible name is "Comment by Ana Silva: <first 40 characters>, 2 replies, resolved", so one person's pins differ, and its tooltip names the author, since two people can share initials. |
| Updates          | Poll every 15–30 s and on tab focus, with ETags so an unchanged page costs almost nothing. Live updates later, behind a transport interface. |
| UI base          | React Aria (unstyled, accessible). No styled design systems.                                                           |
| Motion           | CSS transitions only, under about 200 ms, off with reduced motion.                                                     |
| Theming          | Two built-in looks, Rike Design System (default) and neutral, on CSS variables you can override. No design-system dependency.                                                           |
| Hosting          | Self-hosted: each deployer runs their own copy, on Vercel or their own server. There is no shared public service.          |
| Projects         | Registered from the deployer's config (`RC_PROJECTS`), never from this repo (section 3).                               |
| Export           | Markdown and JSON lines, for pasting into tickets or scripts.                                                          |
| Pictures         | Up to 4 per comment: pasted, dropped or chosen. Downscaled in the browser, stored privately, served only to allowed sites (section 3, "Pictures"). |

## 2. Prior art

### Libraries looked at (December 2026, from their npm tarballs)

| Library                              | Licence                                          | Storage                                                                                                  | Pin anchoring                                                                                         | Worth borrowing                                                                                   |
| ------------------------------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| react-pinmark 0.3.0                  | MIT (LICENSE + package.json)                     | `BackendAdapter`, 7 async methods (get/create/update threads, comments, deletes); Supabase adapter       | Page x/y + unique CSS selector + fractional offset in element + text fingerprint + scroll containers   | **The adapter shape and multi-signal anchor.** Status history events. Pre-1.0, so ideas only.     |
| feedbackerr 0.1.1                    | package.json says MIT; **no LICENSE file**       | `load()/save()` of the whole array; localStorage and HTTP (PUT whole array, last write wins)              | Percent of viewport; breaks on reflow and scroll                                                      | Nothing beyond the simple adapter idea. No code copied (no licence file).                         |
| apostil 0.3.0                        | MIT (LICENSE + package.json)                     | `load(pageId)/save(pageId, threads)`, whole array per page; localStorage, REST, file adapters            | Percent inside a target found by `data-comment-target`, then data-testid, id, aria-label; text context | **`data-comment-target` hook, stable vs structural selector flag, `data-comment-private`.**        |
| @kendew-agency/react-feedback-layer  | MIT (LICENSE + package.json)                     | None: host callbacks (`onConfirm`, `onResolve`)                                                           | Pixels relative to the overlay; breaks on reflow                                                      | Lifecycle events idea only.                                                                       |

GitHub repo pages weren't reachable during the check, so repo-side licence files and commit history weren't verified. **No code from these libraries is copied;** we borrow ideas (interface shapes, anchor signals), which needs no licence. If code is ever copied from react-pinmark or apostil, add it to NOTICE with their MIT notice.

## 3. Data model

On Vercel, storage is **Vercel Blob with private access**. It sits behind a `Store` interface in `apps/api/src/store.ts`, over a small `Files` interface (`files.ts`), so the handler and the browser don't know where the files are.

### Stores

Every project uses the deployment's **default store** unless it names its own. A project can get **its own Blob store** when it needs a clean boundary: its comments never sit next to another project's, the store can be handed over or deleted as a whole, and a leaked store token exposes only that project.

In the default store, projects are kept apart by path (`projects/<projectId>/…`) and by the API, which only answers a project's own allowed origins.

How it works:

- Each store's read-write token is an environment variable of the comments project: `BLOB_READ_WRITE_TOKEN` for the default store, `BLOB_READ_WRITE_TOKEN_<NAME>` for a named store (for example `BLOB_READ_WRITE_TOKEN_ACME`).
- A project picks its store with **`settings.blobStore`**: the store's name (`"ACME"`), or absent for the default store. The registry holds only the name, **never a token**, so reading the registry doesn't expose any store.
- The API resolves the store per request (`settings.blobStore` → env var → `put`/`get`/`list` with that `token`). A project whose store variable is missing answers 503 "not configured", and never falls back to the default store.
- The **registry** (`registry/projects.json`) lives in the default store, so the service can find every project. It holds keys, allowed origins, hashes and settings, no comments.
- **Adding a project:** put it in the `RC_PROJECTS` environment variable (shape: `apps/api/deploy/projects.example.json`) and redeploy. Each new instance adds configured projects whose id and key aren't in the registry yet, and never changes or removes one already there (`src/config.ts`, `src/seed.ts`), so no store token is ever copied to a laptop. The demo project `pk_demo` isn't stored: the API answers it for the deployment's own addresses (production, deployment and branch URLs) unless `RC_DEMO=off`. The build runs `scripts/check-config.ts`, so a bad `RC_PROJECTS` fails the deploy. Changing or removing an existing project is an admin step with `pnpm seed:registry`, which replaces the registry.
- **Removing a project:** export its comments (section 9), delete its `projects/<projectId>/` files (or the whole named store), and remove it from the registry.

### On your own server

`apps/api/src/self-host.ts` runs the same handler as one Node process (`pnpm build:server`, one folder without dependencies). What differs from Vercel:

- **Files:** a folder with the layout below. A write is a temporary file, synced, then renamed into place. The compare-and-swap is a lock per file inside the process, so there must be **one process per folder**.
- **Projects:** `projects.json` is read at every start and is the truth. There's no stored registry, so changes to a project count after a restart. `settings.blobStore` is refused.
- **Rate limits:** in memory, which is exact with one process. They start again with it.
- **Visitors' addresses:** the connection's own, or with `RC_PROXIES` the entry your own proxy added to `X-Forwarded-For`. The rest of that header can be made up, so it's ignored.
- **Static files** (script, fonts, demo page) are read into memory at the start. Request paths are looked up in that list and never reach the disk.

### Blob layout

The same layout in every store:

```
registry/projects.json                      -- default store only. Every project: id, publicKey, name,
                                            -- allowedOrigins, requiresPasscode, passcodeHash?, settings { blobStore?, limits? }
projects/<projectId>/pages/<pageId>.json    -- in the project's store: one file per page { pageKey, threads: Thread[] }
                                            -- pageId = base64url(sha-256(pageKey)), so any path is a safe file name
projects/<projectId>/images/<imageId>       -- in the project's store: a picture's bytes, with its content type
projects/<projectId>/images/<imageId>.json  -- what the server read from them: { id, type, width, height, bytes, uploadedBy (guest id) }
```

- **Reads:** `GET /threads?page=` reads that page's file. The response carries the blob's ETag; the browser sends it back as `If-None-Match`, and an unchanged page answers **304** with no body.
- **Writes** read the file, change it, and save it with `put(path, json, { access: "private", allowOverwrite: true, ifMatch: etag })`. On `BlobPreconditionFailedError` (someone else wrote first) they read again and retry, up to 12 times with a short random delay that grows with each try, then answer 503 so the browser can retry. Two people commenting at once never overwrite each other.
- **New page:** the first write uses `put` without `ifMatch` but with `allowOverwrite: false`; if that fails because the file now exists, it falls back to the read-modify-write loop.
- **Size:** a page file with 200 threads of 5 comments is roughly 300 KB. If a page grows past ~1 MB, split resolved threads into `pages/<pageId>.resolved.json` (later, only if needed).
- **Deletes** (planned) are soft (`deletedAt`), purged by a cleanup command after 30 days. Neither is built yet.
- **Registry** changes are rare (an admin command) and use the same ETag rule. Functions cache it for 60 s.
- **Pictures** are written once and never changed: `put` with `allowOverwrite: false` and no random suffix, private like everything else. The `Files` interface has a small binary side for them (`putBytes`, `getBytes`) in the Blob, disk (bytes plus a `.type` file) and memory stores.

### Pictures

A comment can carry up to 4 pictures (PNG, JPEG or WebP).

1. **In the browser:** people paste a picture into the comment box, drop one on it, or choose "Add picture". The overlay scales it down to at most 1,600 px on the long side and re-encodes it as WebP at quality 0.85 (JPEG where the browser can't write WebP) with `createImageBitmap` and a canvas. Re-encoding keeps only the pixels, so **EXIF data such as the location and camera is dropped.** The original is never uploaded: if re-encoding fails (an old browser, a picture it can't decode), the picture is refused with "Couldn't prepare that picture. Try a screenshot or a different file."
2. **Upload:** each picture goes up at once (`POST /images`, raw bytes), before the comment is posted. Post is disabled until every upload has finished. The server checks the size (2 MB, read with a cap), that the first bytes match the declared type, and reads the width and height from the header (`readImageInfo` in core, no decoding; at most 8,000 px a side). A side over 8,000 px answers 400 `picture_too_large`, with its own message in the overlay. The server records the uploader's guest id in the metadata file (never in comments) and answers with an `ImageRef`.
3. **Posting:** the comment names its pictures as `images: [{ id, alt }]`. The server looks each id up in **that project's** image folder and checks it was uploaded by **the same guest id**, so another project's ids, another reviewer's (seen in a posted comment) or made-up ones all answer 400 "Unknown picture". It attaches the details it stored, never the browser's. A comment with a picture may have no text.
4. **Showing:** pictures are private. `<img>` can't send the guest id or passcode session, so the overlay loads each one through the adapter (`loadImage`) and shows it from an object URL, freed when the thread closes. The HTTP adapter re-wraps the bytes as a Blob of the comment's own picture type and refuses any other type, so even a misconfigured API can't get HTML opened as a same-origin blob URL. Clicking a thumbnail opens the full picture in a new tab. Its alt text is the description, or "Picture from <author>".

**Privacy:** pictures are served only through the API, to the project's allowed origins and (with a passcode) a valid session; there are no public Blob URLs. Responses carry `Cache-Control: private, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`, so a picture can't run as a page, and `Cross-Origin-Resource-Policy: same-site`, so other sites can't embed one with a plain `<img>` (CORP only applies to no-cors loads; the overlay's CORS fetch is unaffected). Exports count pictures but never link them.

**Known gap:** a picture that was uploaded but never posted (the comment was cancelled, or the picture removed) stays in the store. Nothing cleans these up yet. Suggested approach: upload to a pending prefix (`projects/<id>/images/pending/<imageId>`), move (copy, then delete) to `images/<imageId>` when a comment attaches it, and have a scheduled sweep (a Vercel Cron calling an admin route) delete pending pictures older than a day. The upload limits below cap how much can pile up meanwhile.

### Records

```ts
interface Anchor {
  selectors: string[]          // most stable first; tried in order
  stable: boolean              // first selector is an id / data-comment-target / data-testid
  x: number; y: number         // 0–1 within the matched element
  pageX: number; pageY: number // fallback: document position when placed
  viewportWidth: number        // the layout the pin was placed in
  label?: string               // short text of the element, for exports (skipped under data-comment-private)
}
interface Thread  { id, pageKey, pageUrl, anchor, comments: Comment[], resolved, resolvedAt?, resolvedBy?, createdAt, updatedAt }
interface Comment { id, threadId, author: { id, name }, body /* may be "" with pictures */, images?: ImageRef[], createdAt, editedAt? }
interface ImageRef { id /* img_… */, type: "image/webp" | "image/png" | "image/jpeg", width, height, bytes, alt? }
interface Project { id, publicKey, name, allowedOrigins: string[], requiresPasscode, passcodeHash?,
                    settings: { blobStore?: string /* store name; absent = default store */, … } }
```

Limits: body ≤ 2,000 characters, name ≤ 60, page key ≤ 300, anchor ≤ 5 selectors of ≤ 500 characters, ≤ 4 pictures per comment of ≤ 2 MB and ≤ 8,000 px a side, picture description ≤ 200 characters (`LIMITS` in core).

A "page" is a `pageKey`, by default the URL path with a trailing slash removed (`/products/12`). Hosts can pass their own (route patterns, a separate key for screenshot runs).

## 4. API (apps/api)

All under `/api/v1`. Browser calls carry the project's public key as `?key=` (so CORS preflights carry it too) and send `X-Guest-Id` on writes; the browser's `Origin` must be in the project's `allowedOrigins` (CORS answers only for allowed origins). Bodies are JSON.

| Method + path                          | Who          | Does                                                                                                   |
| -------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------ |
| `GET /config`                          | browser      | Project name, whether a passcode is needed, poll interval                                             |
| `POST /session`                        | browser      | `{ passcode }` → short-lived signed token (HMAC, 7 days), sent after as `Authorization: Bearer`        |
| `GET /threads?page=`                   | browser      | Threads of a page with comments; `ETag` header, `If-None-Match` → 304 (cheap polling)                  |
| `POST /threads`                        | browser      | `{ pageKey, pageUrl, anchor, body, authorName, images? }` → thread                                    |
| `POST /threads/:id/comments`           | browser      | `{ body, authorName, images? }` → comment. `images`: `[{ id, alt? }]`, up to 4; body may be empty with one |
| `POST /images`                         | browser      | Raw bytes, `Content-Type: image/webp`, `png` or `jpeg`, ≤ 2 MB → 201 `{ image: ImageRef }`. A write: guest id and write limits apply |
| `GET /images/:id`                      | browser      | The picture's bytes, only for the project's allowed origins (and passcode session); private, immutable, `nosniff`, `default-src 'none'` |
| `PATCH /threads/:id`                   | browser      | `{ anchor? , resolved? }` (move or resolve / reopen)                                                    |
| `DELETE /comments/:id`                 | browser      | Own comment only (guest id matches); soft delete. **Not built yet**                                     |
| `GET /admin/threads?page=&resolved=`   | admin key    | All threads of the project, all pages **Planned.** |
| `PATCH /admin/threads/:id`, `DELETE …` | admin key    | Resolve, reopen, delete threads or comments **Planned.** |
| `GET /admin/export?format=md|json`     | admin key    | Export for triage: lists and reads the project's Blob files (section 9) **Planned.** |

Thread routes (`POST /threads/:id/comments`, `PATCH /threads/:id`) also take `?page=<pageKey>`: each page is one Blob file, so the service needs to know which file to change. The HTTP adapter remembers each thread's page from the last listing.

A page with no file yet answers with ETag `"empty"`, so polling an empty page is a 304 too. CORS exposes `ETag` and `Retry-After`.

The 16 KB JSON limit doesn't apply to `POST /images`: its body is read in pieces and refused with 413 past 2 MB. A file whose first bytes don't match its declared type, an unreadable header or a side over 8,000 px answers 400.

Errors: `{ error: { code, message } }` with 400 (validation), 401 (`passcode_required`, `wrong_passcode`), 403 (origin or key), 404, 413 (too long), 429 (rate limit, `Retry-After`), 503 (not configured, or too many simultaneous writes on one page after 12 tries). A refused origin gets no CORS headers, so the browser can't read the reason and the overlay shows its general "Comments couldn't load" message. One catch-all function (`api/v1/[...path].ts`) routes to a framework-free handler made by `createHandler({ store, rateLimiter, sessionSecret })`, so it's tested without a database.

## 5. Client adapter

The UI never calls `fetch` itself. It talks to a `CommentsAdapter` (`packages/core/src/adapter.ts`), shaped after react-pinmark's backend adapter, so the same UI runs on memory, localStorage, the HTTP service, or a live transport later.

```ts
interface CommentsAdapter {
  listThreads(q: { pageKey: string; since?: string }): Promise<Thread[]>
  createThread(i: { pageKey; pageUrl; anchor; body; author }): Promise<Thread>
  addComment(i: { threadId; body; author }): Promise<Comment>
  updateThread(i: { threadId; anchor?; resolved?; actor }): Promise<Thread>
  deleteComment?(i: { commentId; actor }): Promise<void>
  uploadImage?(file: Blob): Promise<ImageRef>   // pictures; adapters without it offer none
  loadImage?(ref: ImageRef): Promise<Blob>      // pictures are private, so not loaded by URL
}
```

`createThread` and `addComment` take `images?: { id, alt? }[]` from `uploadImage`. The HTTP adapter sends uploads and picture loads with the same headers as every other call (guest id, passcode session); the memory adapter keeps pictures in memory only, so in the demo they don't survive a reload.

How updates reach the browser is a separate, swappable **transport** (`UpdatesTransport` in core): it only says "this page may have changed", and the UI then lists again through the adapter.

```ts
interface UpdatesTransport {
  watch(pageKey: string, onChange: () => void): () => void
}
```

- **Built:** `createPollingTransport` — every 20 s while the tab is visible, and when it regains focus. The HTTP adapter sends the last ETag, so an unchanged page answers 304.
- **Later option:** a WebSocket transport. A Vercel Function upgrades the request (`upgradeWebSocket` from `@vercel/functions` ≥ 3.10), checks the page's Blob ETag every 1–2 s and pushes "changed". The browser reconnects with backoff when the function's time limit ends, and polling stays on as a slow safety net. Not built.

Shipped adapters:

- `createMemoryAdapter()` (core): tests and demos; an `onChange` hook so the demo keeps comments in localStorage, and a `transport` that signals its own changes.
- `createHttpAdapter({ baseUrl, projectKey, storage })`, keeping the last threads and ETag per page; `unlock(passcode)` stores the session token per project in `storage`.
- A local-file store for running the API on a laptop (`pnpm --filter open-website-feedback-api dev`), so local development never needs a Blob store. It shares the read-modify-write code with the Blob store through one small `Files` interface (`read` with `ifNoneMatch`, `write` with `ifMatch`, `list`).

Every adapter validates input the same way (`validateBody`, `validateAnchor` in core), so the memory adapter rejects what the server would.

Identity (`packages/core/src/identity.ts`) takes a `Storage`-like object, so core stays DOM-free: `getGuestId(storage)`, `getAuthorName(storage)`, `setAuthorName(storage, name)`. The React composer asks for the name inline the first time (a text field above the comment box), not with `window.prompt`.

`useThreads` lists on load, on every transport signal and right after the user's own writes. Hidden tabs don't poll. Failures keep the last data and set `status: "stale"`; a first load failure shows the "can't load comments" notice.

## 6. How pins attach to elements

Placing a pin (`packages/react/src/anchor/dom.ts`, adapted from Liveblocks' comments overlay example, see NOTICE):

1. Find the element under the click (ignoring the overlay's own elements, under `data-rc-root` or the script tag's `data-rc-host`).
2. Build selectors, most stable first:
   1. the nearest `[data-comment-target="…"]` (apostil's idea; sites can mark stable regions),
   2. `#id` of the element (if unique),
   3. `[data-testid="…"]` (if unique),
   4. an `nth-child` path from the nearest ancestor with an id,
   5. the full `nth-child` path from `body`.
   Selectors that don't match exactly one element are dropped (react-pinmark's uniqueness check).
3. Store the click's position as a fraction (0–1) of the matched element's box, plus the document position and viewport width as a fallback.
4. Store a short label (the element's accessible name or first 80 characters of text) for exports. Skipped inside `[data-comment-private]`.

Showing a pin: try each selector; use the first that matches a visible element and place the pin at its fractional position. If none matches, place it at the stored `pageX/pageY` and mark it **detached** (dashed outline; the thread says "This part of the page has changed"). A detached pin is kept inside the window width, so a pin placed on a wide screen stays reachable on a narrow one. Pins recompute on resize, on `ResizeObserver` changes to the body, on any scroll (window or a scrolling container, at most once a frame) and after each poll. A pin whose spot is scrolled out of its scrolling container hides until it scrolls back. Pin positions are corrected for the layer's own offset, so a positioned or margined `<body>` doesn't shift them.

Moving a pin: drag it, from the pin or the Move handle in its thread, and on drop re-anchor to the element under it (`updateThread({ anchor })`). A click on Move (or Enter) carries the pin instead: it leaves its spot, glides to the mouse and follows it, swinging, exactly as in a drag, and the next click (or Enter on a focused element) drops it. It waits on its new spot while the move is saved, then its thread reopens there. Keyboard: pins are buttons; arrow keys are not used for moving yet.

Carrying a pin: while placing or moving, the mouse carries the pin itself, standing on its point exactly where the click will put it: the person's own initials and colour for a new comment, or the moved thread's pin with its count. The page cursor hides while the pin shows. Before the mouse first moves, and for keyboard users, the cursor is a small pin drawn the same way, its hot spot on the point. The carried pin hides over the overlay's own controls and for touch, which has no hover.

Keyboard placement: in placing mode, Enter or Space places the pin on the focused element (its centre); Escape cancels. The sidebar lists every thread, so every comment is reachable without hunting pins.

## 7. Abuse protection

- **Origin allowlist** per project; the API answers 403 and no CORS headers for others. (Origins can be forged by scripts outside a browser; the next layers cover that.)
- **Project key** is public and only identifies the project.
- **Optional passcode** per project → signed session token. For client reviews this is the real gate.
- **Rate limits** with **Vercel Firewall** (`checkRateLimit` from `@vercel/firewall`), keyed by project plus IP or guest id: 10 writes a minute and 200 a day per guest, 30 writes a minute per IP, 120 reads a minute per IP, 5 passcode tries a minute per IP. Picture uploads also count as writes and have their own limits on top: 40 a day per guest and 10 a minute per IP. Picture loads have their own read limit, 600 a minute per IP, so a thread full of pictures doesn't eat into polling. Firewall rule ids: `rc-writes-guest-minute`, `rc-writes-guest-day`, `rc-writes-ip-minute`, `rc-reads-ip-minute`, `rc-sessions-ip-minute`, `rc-uploads-guest-day`, `rc-uploads-ip-minute`, `rc-image-reads-ip-minute` (created in the Vercel dashboard: If `@vercel/firewall` rate limit ID = the id, Fixed Window, then 429; see the README). On Pro a window can be at most 600 s, so `rc-writes-guest-day` and `rc-uploads-guest-day` can't be Firewall rules: the memory limiter keeps counting it per instance (open question: a Blob- or KV-backed day counter). Firewall rate limiting costs $0.50 per 1M allowed requests; blocked ones are free. To keep costs down, only low-volume checks are Firewall rules: `rc-writes-guest-minute` 10, `rc-writes-ip-minute` 30 and `rc-sessions-ip-minute` 5, each per 60 s. `rc-uploads-ip-minute` (10) is worth adding as a rule too. `rc-reads-ip-minute` and `rc-image-reads-ip-minute` are deliberately not rules: every open tab polls, so reads are by far the most requests, and the free memory limiter handles them. A check against a rule that doesn't exist isn't billed and falls back to memory. The limiter never fails open: if a Firewall check errors (rule missing or misnamed), a per-instance memory limiter decides instead, and passcode tries are always also counted in memory. Per-project `settings.limits` overrides only change the memory limiter's numbers, not the Firewall rules.
- **Passcodes:** stored as salted scrypt hashes; `POST /session` returns an HMAC-SHA256 token signed with `RC_SESSION_SECRET` (or, when that isn't set, a random secret the API generates once and keeps in the default store at `registry/session-secret.json`, so no secret has to be typed into a dashboard), valid 7 days for that project only. The token carries a fingerprint of the passcode hash, so changing a project's passcode ends every session made with the old one.
- **Pictures** are checked by their first bytes, not their name or declared type, stored privately and served only to allowed origins (section 3, "Pictures"). The browser re-encodes them first, which strips location data.
- **Plain text only**, rendered as text nodes (never HTML). Only http and https addresses become links. Body 1–2,000 characters, name 1–60, anchor JSON ≤ 4 KB, selectors ≤ 5 × 500 characters, page key ≤ 300.
- **Admin view** (planned): resolve, reopen, delete; key revocation; per-project export. Soft delete, purged after 30 days.
- Page URLs are stored as origin and path only, http(s) only: query strings and hashes can carry tokens or emails.
- The local dev server listens on 127.0.0.1 only (its session secret is a known dev value).
- No personal data beyond the typed name. The README tells reviewers not to paste customer data, health data or secrets.

**People sign comments, not AI.** Every name the tool stores, on a comment, a reply, or as who resolved or moved a pin, is a person's. Feedback is a conversation between people, and someone has to stand behind each answer. So an AI agent working for someone signs with that person's name, and that person should see the words before they're sent. `validateName` (core) refuses names of AI assistants, bots and agents with the `ai_name` error (400), whose message tells the agent to use the name of the person it works for. The API, the memory adapter and the overlay's name field all use it, so no route skips the rule. `isAiName` refuses "Claude" alone or with brackets ("Claude (for Ana)"), "Claude Code" and model names, "Ana's Claude", ChatGPT, GPT, Copilot, Gemini and other assistant names, "AI", bot, assistant, agent, and anything signed "for" or "on behalf of" someone. People pass: "Claude Monet", "Jean-Claude", "Ai Tanaka". A person called just Claude is asked to add their surname. Names already stored aren't changed.

## 8. Theming

The default look is Rike Design System: Outfit (bundled as `rc-outfit`, no font service), black and white, square corners, a solid offset shadow, magenta pins and focus. Buttons are calm, as the design system's Button `motion="calm"`: colour and underline on hover, nothing moves. The quieter look is the `neutral` theme: `theme="neutral"` in React, `data-theme="neutral"` on the script tag. The `auto` theme matches the page (below). With any of them, override any `--rc-*` variable on `.rc-root` (or `:root` with the default theme).

| Variable              | Rike (default)            | Neutral                   | Used for                          |
| --------------------- | ------------------------- | ------------------------- | --------------------------------- |
| `--rc-font`           | `rc-outfit`, then system  | system-ui stack           | All text                          |
| `--rc-font-size`      | 0.875rem                  | 0.875rem                  | Body text                         |
| `--rc-line-height`    | 1.5                       | 1.45                      | Text                              |
| `--rc-heading-weight` | 700                       | 600                       | Titles, names, labels             |
| `--rc-bg`             | #ffffff                   | #ffffff                   | Panels, popovers                  |
| `--rc-bg-subtle`      | #f7f7f7                   | #f6f8fa                   | Hover, notices                    |
| `--rc-fg`             | #000000                   | #1f2328                   | Text                              |
| `--rc-fg-muted`       | #5c5c5c                   | #59636e                   | Times, hints (4.5:1 or more)      |
| `--rc-border`         | #bfbfbf                   | #d1d9e0                   | Separators (decorative)           |
| `--rc-border-strong`  | #757575                   | #818b98                   | Input boundaries (3:1 or more)    |
| `--rc-edge`           | #000000                   | #d1d9e0                   | Panel outlines                    |
| `--rc-accent`         | #000000                   | #0b57d0                   | Primary button, pressed toggles   |
| `--rc-accent-fg`      | #ffffff                   | #ffffff                   | Text on the accent                |
| `--rc-accent-hover` / `-active` | #262626 / #4d4d4d | #0a4ab1 / #083d92       | Primary button hover and press    |
| `--rc-pin-1` … `-8`   | data palette (below)      | same                      | One colour per person: pins, stems, points, list badges |
| `--rc-pin-bg`         | unset                     | unset                     | Set it to give every pin one colour |
| `--rc-pin-fg`         | #ffffff                   | #ffffff                   | Initials on pins and badges       |
| `--rc-pin-border`     | #ffffff                   | #ffffff                   | Pin outline, so pins show on any page |
| `--rc-pin-radius`     | 0                         | 50% (round)               | Pin head and point shape          |
| `--rc-link`           | #000000                   | #0b57d0                   | Link buttons                      |
| `--rc-danger`         | #b42318                   | #b3261e                   | Errors                            |
| `--rc-focus`          | #da0097                   | #0b57d0                   | Focus ring (3px)                  |
| `--rc-radius`         | 0                         | 8px                       | Panels, buttons                   |
| `--rc-shadow`         | 6px solid offset          | soft two-layer shadow     | Panels                            |
| `--rc-pin-shadow`     | none                      | soft two-layer shadow     | Pins                              |
| `--rc-hover-decoration` | underline               | none                      | Button labels on hover            |
| `--rc-z`              | 2147483647 (the maximum)  | same                      | Every overlay layer; order comes from DOM order |
| `--rc-pin-size`       | 32px                      | same                      | Pin size (24 px target or more)   |
| `--rc-popover-width`  | 320px                     | same                      | Thread popover                    |
| `--rc-sidebar-width`  | 340px                     | same                      | Comments list                     |

In the script-tag build, set the variables on `[data-rc-host]`: rules on the host element beat the `:host` defaults inside the shadow root.

The overlay uses the maximum z-index for every layer and relies on DOM order (pins, toolbar, notices, list, then popovers in a slot at the end), and it is appended last to `<body>`, so it stays above page content that also uses the maximum (tested on the aggressive-CSS host page).

A design system maps its own tokens onto these, for example `--rc-accent: var(--color-primary)`.

### Matching the page

`auto` starts from neutral and sets what it reads from the page's computed styles (`packages/react/src/match-page.ts`):

| Read from | Sets |
| --- | --- |
| The innermost wrapper that covers the whole page, else `body`, else `html` | Panel background |
| The font, size and colour most of the text uses, headings and code aside | Font, text size (14 to 16px), text colour |
| The filled, button-sized control used most, colourful ones first; else the first link | Accent, its label, focus ring, links, corners |
| Mixes of the text colour into the background | Muted text, borders, hover |

- **Contrast:** text and labels it picks reach 4.5:1, and field outlines and the focus ring 3:1. Where the page's own colours don't, it uses the text colour, black or white. Colours you set yourself aren't corrected.
- **Light and dark:** it reads again when an attribute changes on `html` or `body`, or a class or theme attribute on the two levels inside `body`; when the system setting or the page's path changes; and a few times in the first ten seconds, for apps that draw late. A switch made only deeper than that isn't noticed.
- **Pins** keep their eight colours, because those tell people apart. Only their shape follows the page.
- **Your own `--rc-*` rules win** over what it reads.
- **Pictures and gradients** as a background can't be read. It then goes by whether the text is light or dark.

### Pin colours

Each person gets one colour from an eight-colour categorical data palette, picked from their guest id (`pinColor` in core), so it is the same on every page and visit. Two people can share a colour; the initials on every pin keep them apart, so colour is never the only cue. Resolved pins stay grey.

| Slot | Hex | White initials |
| ---- | --- | -------------- |
| 1 | #da0097 magenta | 4.74:1 |
| 2 | #cf4800 orange | 4.59:1 |
| 3 | #0076d3 blue | 4.63:1 |
| 4 | #00883d green | 4.58:1 |
| 5 | #8557c8 violet | 5.01:1 |
| 6 | #a16800 ochre | 4.67:1 |
| 7 | #0080a0 teal | 4.57:1 |
| 8 | #c43e49 red | 5.08:1 |

All eight sit in one OKLCH lightness band, so no person looks more important. The order passes the colour-blind separation check for neighbours (worst protan ΔE 14.7, OKLab ×100) and keeps neighbours apart for full colour vision (worst ΔE 20). It doesn't pass for every pair at once, which is why initials stay.

### Comment count

Once someone replies, a pin shows how many comments its thread has: a small square on its top-right corner, in the text colour with the pin's white outline, "99+" above 99. A lone comment shows no number, to keep fresh pins clean. The number is hidden from screen readers, whose pin label already says the replies in words. A pin with a number sits above its neighbours, so a close pin never covers it; the pin being placed or carried sits above them all.

## 9. Export

`exportThreads(threads, { format: "markdown" | "json", baseUrl })` in core. Markdown groups by page; each thread shows the page link, the pin label, resolved state, and each comment as "**Name** (date): text", ready to paste into a ticket. JSON lines give one thread per line (page, url, threadId, created, resolved, pin, comments) for scripts. A comment with pictures says "(1 picture)" or "(n pictures)" in Markdown and has `pictures: n` in JSON; pictures are private, so exports carry no links to them. The comments list has a "Copy as Markdown" button.

A planned admin export lists the project's Blob files (`list({ prefix: "projects/<id>/pages/" })`), reads each, and runs `exportThreads`; the endpoint answers 501 until then.

## 10. React package and script tag

- `open-website-feedback` (React 18/19 peer). The host renders `<ReviewComments adapter={…} />` once near the root.
- `open-website-feedback.js`, a Vite library build in IIFE format (`apps/demo/vite.embed.config.ts`) that bundles React, React Aria and the overlay: about 366 KB, 116 KB gzipped. `mountReviewComments()` mounts it in a shadow root and turns on React Aria's shadow-DOM support. Dialogs are labelled by id, because React Aria's title-slot lookup fails inside a shadow root.
- Later: swap React for Preact (aliased as React, ~15 KB) to cut the size; check React Aria works on Preact first. The core stays framework-free, which keeps that step to a build target, not a rewrite.

Usage:

```html
<script src="https://<your-deployment>/v1/open-website-feedback.js"
        data-project-key="pk_…" defer></script>
```

A deployment serves this file at `/v1/open-website-feedback.js`, and it talks to the API on the same address unless `data-api` says otherwise. It mounts into a shadow root on a host element at the end of `body`, so page CSS can't break the overlay and the overlay can't leak styles. `--rc-*` variables still pass through the shadow boundary, so theming works the same.

## 11. UI direction and motion

**Base: React Aria**: unstyled and accessible. Base UI is the fallback if React Aria turns out too heavy for an embedded add-on. No styled design systems (MUI, Chakra and similar): too much code, and their styles would leak into host sites.

**Motion:** plain CSS transitions by default. Motion (motion.dev) only for the few moments that need spring physics, lazy-loaded or kept out of the core bundle. Ideas (not code or installs) from Emil Kowalski's Sonner and Vaul, Rauno Freiberg's interaction work, Animate UI and Motion Primitives, and Figma and Linear comments.

**Micro-interactions:**

| Moment            | Behaviour                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| Comment mode      | The pin follows the mouse on its point, swinging, and the page dims slightly.                   |
| Placing a pin     | The pin stays where it was carried; the composer opens out of it.                               |
| Sending           | The comment shows at once as "sending", then settles. A failed send can be retried in place.    |
| Opening a thread  | The pin grows into the thread card; other pins fade back.                                       |
| Resolving         | The thread shrinks into its pin, which hops as a check draws in place of the initials, then sinks into its spot. A toast offers Undo at once. When someone else resolves it, the pin does the same. |
| Sidebar           | Slides in; clicking a thread scrolls to its pin and highlights it.                              |
| New comments      | The pin pulses once.                                                                            |

**Rules:** under about 200 ms (except a resolved pin leaving, about a second, which nothing waits for); animate only position, size and opacity; respect `prefers-reduced-motion` (no motion, or a simple fade); actions people repeat often get almost no animation; the script-tag build renders inside a shadow DOM.

## 12. Testing

| Check | Command | What it proves |
| --- | --- | --- |
| Unit tests | `pnpm check` | Core, API and React tests: validation, HTTP adapter, handler routes, ETag 304, passcodes, rate limits (memory and Firewall rule mapping), disk, memory and fake-Blob stores with 50 parallel writers, per-project store selection, picture headers, uploads, serving and posting, overlay flows in jsdom (pictures without canvas) |
| End to end | `pnpm e2e` | 16 Playwright tests in Chromium against the demo and a fresh local API (section below) |
| Concurrency | `pnpm load` | 50 parallel threads and 50 parallel replies on one page: all stored, none duplicated. At 200 each, 5 requests ran out of retries (503) and succeeded when retried; nothing lost |

End-to-end tests: place, comment, reply, resolve, Undo and reload; two reviewers in separate browser contexts (B sees A's pin by polling, and it pulses); offline send fails and retries in place with the text kept; wrong origin, missing origin and unknown key refused with 403 and no CORS; wrong passcode refused, right one shows comments, forged token refused; 429 with `Retry-After` and the composer's message; axe (WCAG 2.0–2.2 A/AA tags) on toolbar, composer with an error, thread and list; keyboard only (toolbar arrows, placing with Enter, Ctrl+Enter to post, Esc back to the pin, resolve); reduced motion turns animations off; host pages via the script tag: plain HTML (pins follow reflow; a deleted element falls back to x/y), aggressive CSS (`* { all: unset !important }`, positioned body, max z-index sections), sticky header and scrolling box, a plain-JS single-page app, and a responsive grid at 1440 and 375 px.

**Against a deployment:** add the projects in `apps/api/deploy/e2e-projects.example.json` to `RC_PROJECTS`, then `RC_E2E_BASE_URL=https://… RC_E2E_PASSCODE=… pnpm exec playwright test` runs the suite (minus the dev-only host pages), and `RC_API=…/api/v1 RC_ORIGIN=… pnpm load` the concurrency check. `RC_E2E_BYPASS` takes a Vercel protection-bypass secret if the deployment is behind Vercel's login.

Not covered yet: pictures end to end (paste, drop, the canvas downscale and the new-tab view run only in a real browser), Firefox and Safari, screen readers (axe is not a screen-reader test), touch dragging, more than one API instance (the local-file store is safe in one process only; Blob's `ifMatch` is the cross-instance guard).

## 13. Open questions

1. **Retention:** how long resolved and deleted comments are kept (draft: resolved forever, deleted purged after 30 days).
2. **Status model:** open / resolved only (as today), or open / pending / resolved / dismissed? Draft: open / resolved.
3. **Unused pictures:** uploads that were never posted aren't cleaned up yet (section 3, "Pictures"). Draft: a pending prefix, moved on attach, plus a daily sweep of pending pictures older than a day.
4. **Day limit per guest:** Firewall windows are at most 600 s on Pro, so the 200-a-day write limit is counted per instance in memory. A Blob- or KV-backed counter would make it exact.
