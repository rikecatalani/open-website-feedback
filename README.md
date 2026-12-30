# Open Website Feedback

**[See it and try it](https://rikecatalani.github.io/open-website-feedback/)**: the page has the tool running on it.

Guides: [prototypes made with Claude](https://rikecatalani.github.io/open-website-feedback/guides/claude-prototype/) · [Next.js](https://rikecatalani.github.io/open-website-feedback/guides/nextjs/) · [Webflow](https://rikecatalani.github.io/open-website-feedback/guides/webflow/) · [Framer](https://rikecatalani.github.io/open-website-feedback/guides/framer/) · [self-hosting](https://rikecatalani.github.io/open-website-feedback/guides/self-hosted/) · [compared with other tools](https://rikecatalani.github.io/open-website-feedback/guides/compare/)

Free, open-source website feedback tool. Pin comments on prototypes, staging and live sites, with no login for reviewers. Self-hosted on Vercel or your own server. A self-hosted alternative to Marker.io, BugHerd and Liveblocks Comments.

Click a spot on the page and write a comment; the pin stays attached to that part of the page. Others reply and resolve. Nobody needs an account.

It's for designers, developers and their reviewers: put it on a prototype, a staging site or a client preview, and collect feedback where it belongs instead of in screenshots and long email threads.

- **Pins stay put.** A pin attaches to the element you clicked, not to a screen position, so it follows the layout when the window changes size.
- **No logins.** Reviewers type their name once. Each site is a project with its own allowed addresses, and can have a passcode.
- **Yours to run.** You run your own copy, on [Vercel](#self-host-on-vercel) (the quickest) or on [any server with Node or Docker](#run-it-on-your-own-server). Comments stay with you. There is no shared service.
- **Pictures:** paste, drop or add up to 4 screenshots per comment. They're scaled down and stripped of location data in the browser, kept private in your store, and shown only on your allowed sites.
- **Two ways in:** a React component, or one script tag on any site.
- **Accessible:** keyboard-only use, screen-reader names, reduced motion, tested with axe against WCAG 2.2 AA.

## Self-host on Vercel

You need a Vercel account and a copy of this repo on GitHub, GitLab or Bitbucket.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Frikecatalani%2Fopen-website-feedback&root-directory=apps%2Fapi&project-name=open-website-feedback&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

The button copies the repo to your account, creates the project and adds a private Blob store. To set it up by hand:

1. **Import the repo** in Vercel (Add New → Project). Set **Root Directory** to `apps/api`. Keep the other settings: `apps/api/vercel.json` sets the build.
2. **Add a Blob store:** in the project, open Storage → Create → Blob, choose **Private**, and connect it to the project. This adds `BLOB_READ_WRITE_TOKEN`.
3. **Deploy.** Open your deployment's address: the demo page runs on it with comments turned on (project key `pk_demo`, allowed only on your deployment's own addresses). Anyone who finds that address can leave comments there, and they are stored in your Blob store. Set `RC_DEMO=off` to turn the demo off.
4. **Register your sites** (next section), then redeploy.

Until a Blob store is connected, the API answers 503 "not configured".

### Register a site

Each site that shows comments is a **project**: an id, a public key, and the exact addresses (origins) allowed to use it. Put your projects in the `RC_PROJECTS` environment variable as JSON (on your own server, in `projects.json`). [`apps/api/deploy/projects.example.json`](apps/api/deploy/projects.example.json) shows the shape:

```json
[
  {
    "id": "my-prototype",
    "publicKey": "pk_my_prototype",
    "name": "My prototype",
    "allowedOrigins": ["https://my-prototype.example.com", "http://localhost:3000"]
  }
]
```

- `publicKey` starts with `pk_`. It's public: it only says which project a page belongs to. Access is controlled by `allowedOrigins`, and by a passcode if you set one.
- `allowedOrigins` are exact: scheme, host and port, no path, no trailing slash.
- **Passcode:** run `pnpm hash:passcode`, then add `"requiresPasscode": true` and the printed `"passcodeHash": "scrypt$…"` (the example file's placeholder is refused). Share the passcode with your reviewers yourself; it's never stored.
- **Limits:** `"settings": { "limits": { "writesPerGuestPerMinute": 20 } }` overrides the defaults for that project. Where a Firewall rule for that limit exists (below), the rule's number applies instead.
- **A store of its own:** `"settings": { "blobStore": "ACME" }` keeps a project's comments in a separate Blob store, connected as `BLOB_READ_WRITE_TOKEN_ACME` (see [docs/design.md, section 3](docs/design.md#3-data-model)).

On Vercel, after you change `RC_PROJECTS`, redeploy. The build checks the JSON and fails with a message naming the field if something is wrong. The API then adds new projects to the registry in your Blob store and **never changes or removes a project that's already there**. To change or remove one, write the whole list again with `BLOB_READ_WRITE_TOKEN=… pnpm seed:registry projects.json` (it replaces the registry; get the token from the store's settings in Vercel).

### Environment variables

| Variable | Needed | What it does |
| --- | --- | --- |
| `BLOB_READ_WRITE_TOKEN` | Yes | The private Blob store for comments and the project registry. Added when you connect the store. |
| `RC_PROJECTS` | To add your sites | Your projects as JSON (above). |
| `RC_DEMO` | No | `off` turns off the demo project (`pk_demo`) on your deployment's own addresses. |
| `RC_SESSION_SECRET` | No | Signs passcode sessions. Without it, the API generates a secret once and keeps it in the Blob store. |
| `BLOB_READ_WRITE_TOKEN_<NAME>` | No | Extra Blob stores for projects that set `settings.blobStore`. |

### Rate limits (optional)

Without Firewall rules, the API counts requests in each running instance's memory, which is a weaker limit when Vercel runs several instances. Passcode tries are always also counted in memory. For limits that hold across instances, add these rules in your project's Firewall (Firewall → Rules → New rule: If `@vercel/firewall` rate limit ID equals the id → Rate limit, Fixed window, 60 s → 429):

| Rule id | Suggested limit |
| --- | --- |
| `rc-writes-guest-minute` | 10 per guest |
| `rc-writes-ip-minute` | 30 per IP |
| `rc-sessions-ip-minute` | 5 passcode tries per IP |
| `rc-uploads-ip-minute` | 10 picture uploads per IP |

Reads are deliberately not a Firewall rule: every open tab polls, so they're most of the traffic, and the memory limiter handles them for free.

### Costs at a glance

Everything runs on your Vercel account, so you pay Vercel's usual rates for your plan, and nothing else. Check [vercel.com/pricing](https://vercel.com/pricing) for current numbers.

| What | How much it uses |
| --- | --- |
| Function requests | Each open page asks for changes every 20 seconds while its tab is visible (every 5 seconds on the built-in demo page). One reviewer with one tab for an hour is about 180 requests. |
| Blob | Small JSON files: one per page with comments, plus the registry. An unchanged page answers 304 without a download. Each comment is one read and one write. |
| Firewall rules | Optional. Vercel bills rate-limit checks that are allowed; blocked ones are free. |
| Bandwidth | The script-tag build is about 116 KB gzipped, loaded once per visit and cached. |

For a few reviewers on a handful of pages, usage stays small. Watch the Usage tab in Vercel for the first weeks.

## Run it on your own server

For any machine that runs Node 20.12+ or Docker and keeps its files: a virtual server, a computer at work, or a host that offers a persistent disk. Hosts that run code only per request, with no disk of their own, won't work.

It's one small program. Comments and pictures are files in one folder.

### With Docker

1. Get a copy of this repo on the server.
2. Copy `apps/api/deploy/projects.example.json` to `projects.json` in the repo's main folder, and [put your own sites in it](#register-a-site).
3. In `compose.yaml`, set `RC_PUBLIC_URL` to the address the service will have.
4. Start it:

```bash
docker compose up -d --build
```

### With Node

Build it on any computer with Node 22+ and pnpm:

```bash
pnpm install && pnpm build:server
```

That fills `apps/api/dist`. Copy that folder to the server; there's nothing to install there. Put your `projects.json` next to `server.js`, and start it from that folder:

```bash
RC_PUBLIC_URL=https://comments.example.com node server.js
```

Use your system's service manager (systemd, pm2) to keep it running.

### Put https in front

Browsers block an `http` service on an `https` site, so it needs a web server with a certificate in front. With [Caddy](https://caddyserver.com), this is the whole configuration, and the certificate is automatic:

```
comments.example.com {
	reverse_proxy localhost:8080
}
```

Then open the address: the demo page appears, and you can leave a comment on it. Your script tag loads from there too: `https://comments.example.com/v1/open-website-feedback.js`.

### Good to know

- **Changing sites:** edit `projects.json` and restart. Unlike on Vercel, every change counts, including a new address or passcode, and a site you remove stops working. Its comments stay on disk.
- **Passcode:** `node server.js hash-passcode`, or `docker compose run --rm comments node server.js hash-passcode`, prints the value for `passcodeHash`.
- **Back up the data folder.** It's the only copy of your comments. With Docker it's the `comments` volume.
- **Run one copy at a time.** Two running on the same folder can lose comments.

| Variable | Default | What it does |
| --- | --- | --- |
| `RC_PUBLIC_URL` | `http://localhost:<port>` | The address people use. The demo page works only there. |
| `RC_PROXIES` | `0` | How many of your own proxies stand in front. Set `1` behind Caddy or nginx, or all visitors share one rate limit. Leave it at `0` without one: otherwise visitors can dodge the limits. |
| `RC_DATA_DIR` | `data` | The folder for comments, pictures and the session secret. |
| `RC_PROJECTS_FILE` | `projects.json` | Your sites. `RC_PROJECTS` with the JSON itself works too, and wins. |
| `PORT`, `HOST` | `8080`, `0.0.0.0` | Where it listens. Use `HOST=127.0.0.1` when the proxy is on the same machine. |
| `RC_DEMO` | on | `off` removes the demo page. |
| `RC_SESSION_SECRET` | made once | Signs passcode sessions. |

## Use it with your AI agent

The `add-website-feedback` skill adds the tool to a prototype, checks that it works, and reads the comments back to you. It's in the open [Agent Skills](https://agentskills.io) format, which Claude Code, Codex, Cursor and others read. In a terminal, in your project:

```bash
npx skills add rikecatalani/open-website-feedback
```

Or, in Claude Code, as a plugin:

```bash
claude plugin marketplace add rikecatalani/open-website-feedback
```

```bash
claude plugin install open-website-feedback@open-website-feedback
```

Then ask, for example, "let my client leave comments on this prototype" or "what did people say?". It shows you every reply before sending it under your name. The skill is in [`claude-plugin/skills/add-website-feedback`](claude-plugin/skills/add-website-feedback/SKILL.md).

## Add it to your site

### Script tag

```html
<script src="https://<your-deployment>/v1/open-website-feedback.js" data-project-key="pk_my_prototype" defer></script>
```

The overlay mounts in a shadow root, so your page's CSS can't break it and its CSS can't leak out. It talks to the API on the same address it was loaded from. Options:

- `data-api="https://…/api/v1"` uses another API address.
- `data-poll-ms="20000"` sets how often it checks for new comments, in milliseconds (at least 1000).
- `data-theme="auto"` matches your page, and `data-theme="neutral"` is a quiet look with the system font. See [Make it look like your site](#make-it-look-like-your-site).
- `?comments=off` in the page address hides it, for clean screenshots.

### React

```bash
npm install open-website-feedback
```

(Not on npm yet. Until then, build it from this repo: `pnpm build`, then use `packages/react`.)

```tsx
import { ReviewComments, createHttpAdapter } from "open-website-feedback"
import "open-website-feedback/styles.css"

const adapter = createHttpAdapter({
  baseUrl: "https://<your-deployment>/api/v1",
  projectKey: "pk_my_prototype",
  storage: localStorage,
})
// or createMemoryAdapter() for tests and demos

export function App() {
  return (
    <>
      <YourApp />
      <ReviewComments adapter={adapter} />
    </>
  )
}
```

In Next.js, put that component in its own `"use client"` file (`comments.tsx`, say, as the default export) and load it from another client component, because it only runs in the browser:

```tsx
"use client"
import dynamic from "next/dynamic"

export const Comments = dynamic(() => import("./comments"), { ssr: false })
```

Then put `<Comments />` in your root layout. Or use the script tag with `next/script`: see the [Next.js guide](https://rikecatalani.github.io/open-website-feedback/guides/nextjs/).

### Make it look like your site

**No design system?** Use `data-theme="auto"` (in React, `theme="auto"`). The tool reads your page's background, text, font, main button and corners, and follows light and dark. It corrects colours that would be hard to read.

**Have a design system?** Point the tool at your own tokens, in your site's CSS. Anything you leave out, auto fills in:

```css
[data-rc-host] {
  --rc-font: var(--your-font);
  --rc-accent: var(--your-primary);
  --rc-accent-fg: var(--your-text-on-primary);
  --rc-radius: var(--your-corner);
}
```

In React, use `.rc-root` instead of `[data-rc-host]`. Every variable is in [docs/design.md, section 8](docs/design.md#8-theming). Or ask your AI agent: "make the comments match our design system".

### Tips

- **Pages:** comments belong to the URL path (`/products/12/` and `/products/12` share). Pass `pageKey` to choose your own.
- **Stable pins:** add `data-comment-target="summary-card"` to parts of the page whose markup may change; pins attach to them first. `id` and `data-testid` also count.
- **Private text:** inside `data-comment-private`, pins don't record the element's text.
- **Exporting:** the comments list has "Copy as Markdown", ready to paste into a ticket or issue.
- **AI agents sign as the person they work for.** An agent that replies to, resolves or moves comments (through the API or the overlay) uses that person's name, never its own: "Ana", not "Claude (for Ana)". Someone has to stand behind each answer. The tool enforces this: names of AI assistants, bots and agents are refused with `400 ai_name`, and the message says to sign as the person instead. A person called Claude adds their surname.
- **Don't paste customer data, health data or secrets into comments,** or screenshots of them. Anyone who can open the page can read comments and see their pictures.
- **Found a security problem?** Report it privately: see [SECURITY.md](SECURITY.md).

## Develop

Needs Node 20+ and pnpm.

```bash
pnpm install
pnpm build
pnpm --filter open-website-feedback-api dev
```

```bash
pnpm --filter open-website-feedback-demo dev:api
```

Open http://localhost:5178 (the local `pnpm dev` servers are separate from a deployment), choose the comment button at the bottom right, and click anywhere on the page. The local API keeps comments in `apps/api/.data/dev`, with the test projects in `apps/api/dev/projects.json`. `?rc-key=pk_passcode` tries a project with a passcode (`letmein-dev`, a fake local value). The host test pages (the script tag on plain HTML, aggressive CSS, sticky headers, a single-page app and a responsive layout) are at http://localhost:5178/hosts/.

Without the API, `pnpm dev` runs the demo on an in-memory store kept in your browser.

| Folder | Package | What it is |
| --- | --- | --- |
| `packages/core` | `open-website-feedback-core` | Types, the adapter interface, validation, guest identity, export. No DOM. |
| `packages/react` | `open-website-feedback` | The overlay: toolbar, pins, threads, composer, comments list. |
| `apps/api` | `open-website-feedback-api` | The service: handler, Blob and local-file stores, passcodes, rate limits, local server. |
| `apps/demo` | `open-website-feedback-demo` | A demo site, host test pages, and the script-tag build (Vite). |
| `apps/site` | `open-website-feedback-site` | The website: a prerendered page with the tool running on it, and guides. |
| `apps/showcase` | `open-website-feedback-showcase` | The made-up doughnut shop in the clips and pictures. |
| `claude-plugin/` | | The skill for AI agents and its helper script. |
| `e2e/` | | Playwright tests against the demo and the local API. |
| `scripts/` | | Config check, concurrency check, passcode hashing, registry seeding, renaming. |
| `docs/` | | [Design doc](docs/design.md). |

### The website

```bash
pnpm --filter open-website-feedback-site dev
```

Open http://localhost:5180. It needs Node 22 or newer. It's on GitHub Pages at https://rikecatalani.github.io/open-website-feedback/, published from `main` once all checks pass (`.github/workflows`). `SITE_URL` is the address the build uses for its files, the canonical link and the share picture. On Vercel, make a second project with **Root Directory** set to `apps/site`; it uses Vercel's production address without `SITE_URL`. After changing how the tool looks, remake the pictures with `pnpm --filter open-website-feedback build` and then `pnpm --filter open-website-feedback-site media`. The styles and components in `apps/site/src/rike` are copies ([SOURCE.md](apps/site/src/rike/SOURCE.md)).

### Checks

```bash
pnpm check
```

Builds, typechecks and runs the unit tests (Vitest; React tests in jsdom) and the Claude skill's script tests (Node's test runner).

```bash
pnpm e2e
```

Playwright (Chromium) against the demo and a fresh local API: the comment flow, two reviewers, offline retry, wrong origin, passcode, rate limit, axe (WCAG 2.2 AA), keyboard only, reduced motion, and the host pages at 1440 and 375 px. The first run may need `pnpm exec playwright install chromium`.

```bash
pnpm load
```

50 parallel comments and 50 parallel replies on one page against a fresh local API; checks that the ETag retry loses nothing (`pnpm load 200` for more).

GitHub runs all of this on every push, in Chromium, Firefox and WebKit (`.github/workflows/checks.yml`). Not set up yet: a linter and formatter.

## Licence

The comment tool is MIT, see [LICENSE](LICENSE). That covers the packages, the service, the demo and the skill, with the tool's default look.

The website's design, the illustrations, the pictures in `docs/media` and Rike Catalani's brand are not MIT: all rights reserved, see [apps/site/LICENSE.md](apps/site/LICENSE.md).

Pin anchoring is adapted from Liveblocks' Apache-2.0 comments overlay example; see [NOTICE](NOTICE) and [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt).
