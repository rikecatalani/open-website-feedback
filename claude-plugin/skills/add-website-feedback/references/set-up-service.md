# Set up the comment service

Do this once. One service handles all of someone's sites. It takes a Vercel account, and a GitHub, GitLab or Bitbucket account for the copy of the code.

The user does the steps in their own accounts. Guide them one step at a time, and never ask them to paste a password, token or passcode into the chat.

## Steps

1. **Deploy.** They open this link, sign in, keep the settings as they are, and press Deploy:
   `https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Frikecatalani%2Fopen-website-feedback&root-directory=apps%2Fapi&project-name=open-website-feedback&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D`
   This copies the code to their account and adds private storage for the comments.
2. **Get the address.** Vercel shows it when it's done, such as `https://open-website-feedback-abc.vercel.app`. Use the project's main address, not the long one for a single deployment, which stops being current after the next deploy.
3. **Check it.** They open the address. A demo page appears, and they can leave a comment on it. Anyone who finds the address can too. If the comment doesn't send, storage isn't connected: in the Vercel project, Storage → Create → Blob → Private → Connect, then redeploy.
4. **Make sure reviewers can reach it.** If the address asks visitors to log in to Vercel, the project has Deployment Protection on, and reviewers will see no comments. It's under Settings → Deployment Protection. The production address must be open. Turning this off makes the service's address public, so explain that and let them decide. The list of allowed sites still guards the comments in browsers.
5. **Register the site** (step 2 of the skill): Settings → Environment Variables → `RC_PROJECTS`, for Production. If Vercel offers to make the value sensitive or secret, say no: a hidden value can't be read back, so they couldn't add a second site to it. Then Deployments → the latest one → Redeploy. A mistake in the text fails the build, and the log names the field.

Optional: set `RC_DEMO` to `off` and redeploy to turn comments off on the demo page. Comments already there stay in storage.

## On their own server instead

For someone with a server that runs Node 20.12+ or Docker and keeps its files, or whose work can't be on Vercel. It needs a web address with https, so it's more work: say so before starting. The steps are in the README, "Run it on your own server" (`https://github.com/rikecatalani/open-website-feedback#run-it-on-your-own-server`). Read it and follow it.

What matters most:

- The sites are in `projects.json`, not in `RC_PROJECTS`. The entry looks the same. Any change counts after a restart, a passcode too.
- Behind a proxy (Caddy, nginx), `RC_PROXIES` must be `1`. Otherwise all reviewers share one limit and get "too many requests".
- The data folder is the only copy of the comments. Ask who backs it up.
- Changing a server is a change to something live. Show each command, and run it only after a yes.

## Passcode

With a passcode, reviewers type it once before they see any comments. In a copy of the service's repo, the user runs this in their own terminal, so the passcode stays out of the chat:

```bash
pnpm install && pnpm hash:passcode
```

It prints a `scrypt$…` value. The user pastes it into the entry in Vercel, in place of `PASTE_THE_scrypt$_VALUE_HERE`. This has to happen **before the first redeploy that includes the site**. Added later, the passcode is ignored and the comments stay open. Afterwards, `check` must say "with a passcode". The user sends the passcode to reviewers themselves.

For you to read the comments, the user saves the passcode in a file called `.website-feedback-passcode` next to `website-feedback.json`. Add that name to `.gitignore` first; the script refuses to use the file otherwise. The script reads it, so you don't need to open it.

## Cost

On Vercel, they pay Vercel's normal rates for their plan and nothing else. A handful of reviewers uses very little. Current prices are at vercel.com/pricing; check there instead of quoting from memory. Vercel's free plan is for non-commercial use, so client work may need a paid one.
