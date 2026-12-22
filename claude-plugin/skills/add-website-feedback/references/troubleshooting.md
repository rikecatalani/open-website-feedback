# When comments don't show up

Run `comments.mjs check` first. Then match what you see.

| What you see | Why | Fix |
| --- | --- | --- |
| The address "isn't allowed", or 403 in the browser | The address isn't on the list, the key is wrong, or the service wasn't redeployed | Compare the address in the browser with the list, character by character: http or https, `www`, port |
| Works on the shared link, not on a preview link | Every preview deployment has its own address | Share and register the production address. A branch address is stable too, but Vercel often asks visitors to log in there |
| Works on localhost, not when shared | The change isn't deployed, or only localhost is registered | Deploy it, or register the shared address |
| The script returns a login page or 401 | Deployment Protection is on for the service | Step 4 in `set-up-service.md` |
| 503 | No storage is connected to the service | Step 3 in `set-up-service.md` |
| "Refused to load the script" or "refused to connect" in the console | The site's Content Security Policy | Add the service's address to `script-src` and `connect-src`, `blob:` to `img-src`, and `'unsafe-inline'` to `style-src`. The bolder default look also needs `font-src`. Ask first: this loosens a security setting. If the policy uses nonces or `strict-dynamic`, the script tag needs the site's nonce, and the comment styles may still be blocked |
| No button, no errors | `?comments=off` in the address, or the tag isn't on that page | Check the page's HTML for `data-project-key` |
| The page was opened from a file (`file://`) | A file has no address to allow | Serve the folder: `npx serve`, then register that localhost address |
| Two buttons | The tag is in both a layout and a page | Keep the one in the layout |
| A pin moved to an odd place | The element it was on changed or is gone | Put `data-comment-target="some-name"` on parts whose markup changes often |
| Every pin shows on every view | The site uses hash routes (`/#/menu`) | The script tag can't separate them. Move to normal routes, or use the React component and pass `pageKey` |
| 429 | Too many requests in a minute | Wait a minute. `comments.mjs` retries by itself |

## Changing a registered site

On their own server, edit `projects.json` and restart: that's all.

On Vercel, the service copies each project from `RC_PROJECTS` once, the first time it sees it. Later edits to that entry do nothing: not a new address, and **not a passcode**. Two ways forward:

- **A new key (simplest, before anyone has commented):** add an entry with a new id and key, and change the key in the script tag and `website-feedback.json`. Comments under the old key don't move.
- **Keep the comments:** rewrite the whole list. In a copy of the service's repo, the user runs `pnpm install`, `pnpm --filter open-website-feedback-core build`, then `pnpm seed:registry projects.json` with `BLOB_READ_WRITE_TOKEN` set in their own terminal (from the Blob store's page in Vercel). The file must hold **every** project, because it replaces the whole list and a missing one stops working. Start from the current `RC_PROJECTS`, plus anything changed this way before. Update `RC_PROJECTS` to match. The token gives full access to all comments, so it stays out of the chat.
