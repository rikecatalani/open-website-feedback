import type { ReactNode } from "react"
import { OWN_SERVER, REGISTER, REPO, SETUP, STYLE } from "@/links"
import { buttonVariants } from "@/rike/components/button"
import { CodeBlock } from "@/rike/components/code-block"
import { Step, Steps } from "@/rike/components/steps"
import { TextLink } from "@/rike/components/text-link"
import { ExternalLink, Footer, Header, SkipLink, Wrap } from "./sections/frame"
import { GUIDES, guideHref, type GuideSlug } from "./guide-list"

/*
 * One page per real question, each prerendered to its own address (scripts/prerender.mjs).
 * Facts about other products come from their own sites: check them again before changing CHECKED.
 */
const CHECKED = "23 December 2026"

const INSTALL = "npx skills add rikecatalani/open-website-feedback"

const TAG = `<script
  src="https://<your-service>/v1/open-website-feedback.js"
  data-project-key="pk_my_prototype"
  data-theme="auto"
  defer
></script>`

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-12 max-w-prose">
      <h2 className="type-heading">{title}</h2>
      <div className="mt-4 grid gap-4 type-body">{children}</div>
    </section>
  )
}

const List = ({ children }: { children: ReactNode }) => <ul className="grid list-disc gap-2 pl-5">{children}</ul>

const Code = ({ children }: { children: string }) => <code className="font-mono text-[0.9em]">{children}</code>

/** The first step is the same everywhere. */
function ServiceStep() {
  return (
    <Step title="Set up your comment service, once">
      <p>
        It keeps the comments, and one copy serves all your sites.{" "}
        <ExternalLink href={SETUP}>Deploy it to Vercel</ExternalLink> or{" "}
        <ExternalLink href={OWN_SERVER}>run it on your own server</ExternalLink>.
      </p>
    </Step>
  )
}

function RegisterStep({ children }: { children: ReactNode }) {
  return (
    <Step title="Register your site's address">
      <div className="grid gap-2">
        {children}
        <p>
          <ExternalLink href={REGISTER}>How to register a site</ExternalLink>
        </p>
      </div>
    </Step>
  )
}

const ExactAddresses = () => (
  <p>
    Addresses are exact: https or http, with or without www. Add every one you'll use from the start. On Vercel, a site
    that's already registered doesn't pick up later changes by itself.
  </p>
)

function ClaudePrototype() {
  return (
    <>
      <Part title="The short way: ask Claude Code">
        <p>
          If your prototype is a project on your computer, install the skill in its folder, then ask in your own words.
        </p>
        <CodeBlock title="Paste this in your terminal" code={INSTALL} />
        <p>
          Then: “Let my client leave comments on this prototype”. It helps you set up the service, adds the tool, checks
          it works, and can read the comments back to you later. Replies wait for your OK and go out under your name.
        </p>
      </Part>
      <Part title="If it's an artifact on claude.ai">
        <p>
          The tool can't run inside a published artifact. According to{" "}
          <ExternalLink href="https://code.claude.com/docs/en/artifacts#page-constraints">Anthropic's docs</ExternalLink>
          , artifact pages load scripts only from a few public libraries and can't call other services, and this tool
          needs both. So host the prototype yourself:
        </p>
        <Steps>
          <Step title="Get the prototype out">
            <p>
              Download it as HTML if your artifact offers that, or ask Claude Code to make it as a normal web project.
              Parts that rely on Claude itself, such as saved data or connected tools, stop working outside it.
            </p>
          </Step>
          <Step title="Put it online">
            <p>Any host works: Vercel, Netlify, GitHub Pages or your own. Opening the file from your computer doesn't.</p>
          </Step>
          <ServiceStep />
          <RegisterStep>
            <ExactAddresses />
            <p>
              On GitHub Pages, that's <Code>https://your-name.github.io</Code> without the folder. On Vercel and Netlify,
              use the main address, not the one made for each deploy.
            </p>
          </RegisterStep>
          <Step title="Add the tag before </body>">
            <CodeBlock className="mt-2 min-w-0 text-foreground" title="In your HTML" code={TAG} />
          </Step>
        </Steps>
      </Part>
      <Part title="When an artifact's own comments are enough">
        <p>
          Artifacts have comments built in. If everyone who reviews has a Claude account and you can invite them, use
          those. This tool is for clients who only have a link.
        </p>
      </Part>
    </>
  )
}

const NEXT_SCRIPT = `import Script from "next/script"

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Script
          src="https://<your-service>/v1/open-website-feedback.js"
          data-project-key="pk_my_prototype"
          data-theme="auto"
        />
      </body>
    </html>
  )
}`

function NextJs() {
  return (
    <>
      <Part title="Add it to every page">
        <Steps>
          <ServiceStep />
          <RegisterStep>
            <p>
              Your main address, and <Code>http://localhost:3000</Code> to try it while you work.
            </p>
            <ExactAddresses />
          </RegisterStep>
          <Step title="Add the script to your root layout">
            <CodeBlock className="mt-2 min-w-0 text-foreground" title="app/layout.tsx" code={NEXT_SCRIPT} />
          </Step>
        </Steps>
        <p>
          That's all. Moving between pages with Next.js links works: each page shows its own comments. We checked this
          with Next.js 16.5 and the App Router.
        </p>
      </Part>
      <Part title="Only on previews, not on your live site">
        <p>
          Put the key in an environment variable, such as <Code>NEXT_PUBLIC_FEEDBACK_KEY</Code>, set it only where you
          want comments, and render the script when it's there. Next.js fixes these values when it builds, so build again
          after a change. The key is public, so it's fine in the browser.
        </p>
      </Part>
      <Part title="Vercel preview links">
        <List>
          <li>
            Every deployment gets a new address, so it can't be registered ahead. Use the branch address
            (<Code>project-git-branch-team.vercel.app</Code>), which stays the same, or your main one.
          </li>
          <li>
            Vercel asks visitors to log in to previews by default. Your client would meet a login page before your
            prototype. Share your main address, or change Deployment Protection in the project's settings.
          </li>
        </List>
      </Part>
      <Part title="If you have a Content Security Policy">
        <p>
          Add your service's address to <Code>script-src</Code> and <Code>connect-src</Code>, <Code>blob:</Code> to{" "}
          <Code>img-src</Code>, and <Code>'unsafe-inline'</Code> to <Code>style-src</Code>. That loosens a security
          setting, so talk to whoever looks after it first.
        </p>
      </Part>
      <Part title="Prefer a React component?">
        <p>
          There's one, for when you want to pass your own options. It runs only in the browser, so load it with{" "}
          <Code>ssr: false</Code>. <ExternalLink href={`${REPO}#react`}>See the example</ExternalLink>.
        </p>
      </Part>
    </>
  )
}

function Webflow() {
  return (
    <>
      <Part title="Add it to your site">
        <Steps>
          <ServiceStep />
          <RegisterStep>
            <p>
              Your staging address (<Code>https://your-site.webflow.io</Code>) and your own domain, if you have one.
            </p>
            <ExactAddresses />
          </RegisterStep>
          <Step title="Paste the tag in Webflow">
            <p>For the whole site: Site settings, Custom code, Footer code. For one page: its settings, {"Before </body> tag"}.</p>
            <CodeBlock className="mt-2 min-w-0 text-foreground" title="Footer code" code={TAG} />
          </Step>
          <Step title="Publish">
            <p>Publish to staging, open it, and leave a comment to check. Then send your client the staging link.</p>
          </Step>
        </Steps>
      </Part>
      <Part title="Good to know">
        <List>
          <li>Custom code needs a paid Webflow site plan or workspace. The free Starter plan doesn't have it.</li>
          <li>
            Test on the published staging site. Webflow's preview runs on an address of its own, so comments don't load
            there unless you register that too.
          </li>
          <li>If you change your staging name, the address changes, and you need to register the new one.</li>
          <li>To take comments off before launch, remove the tag and publish again.</li>
        </List>
      </Part>
    </>
  )
}

function Framer() {
  return (
    <>
      <Part title="Add it to your site">
        <Steps>
          <Step title="Publish your site once">
            <p>Framer gives it an address when you publish. You need that address in the next steps.</p>
          </Step>
          <ServiceStep />
          <RegisterStep>
            <p>
              Your Framer address (it ends in <Code>framer.app</Code> or <Code>framer.website</Code>) and your own
              domain, if you have one.
            </p>
            <ExactAddresses />
          </RegisterStep>
          <Step title="Paste the tag in Framer">
            <p>In Site Settings, open Custom Code and add a script at the end of body. If it asks how often to run it, choose Once.</p>
            <CodeBlock className="mt-2 min-w-0 text-foreground" title="End of body" code={TAG} />
          </Step>
          <Step title="Publish again">
            <p>Open the published site and leave a comment to check it.</p>
          </Step>
        </Steps>
      </Part>
      <Part title="Good to know">
        <List>
          <li>Custom code runs only on the published site, not in Framer's preview.</li>
          <li>Check that your Framer plan includes custom code. Their pricing page doesn't make it clear for free sites.</li>
          <li>With staging or branches, each has its own address. Register the ones your client will open.</li>
        </List>
      </Part>
    </>
  )
}

const COMPARE: { name: string; href: string; what: string; licence: string; runs: string; price: string; guests: string }[] = [
  {
    name: "Open Website Feedback",
    href: REPO,
    what: "Comments pinned to the page",
    licence: "Open source, MIT",
    runs: "Your Vercel account or server",
    price: "Free, plus your hosting",
    guests: "Yes, they type a name",
  },
  {
    name: "Marker.io",
    href: "https://marker.io/pricing",
    what: "Website feedback and bug reports, sent to your project tools",
    licence: "No public source found",
    runs: "Their service",
    price: "From $39 a month, paid yearly. 15-day trial",
    guests: "Yes, through its widget",
  },
  {
    name: "BugHerd",
    href: "https://bugherd.com/pricing",
    what: "Clients click and comment. Each comment is a task on a board",
    licence: "No public source found",
    runs: "Their service",
    price: "From $42 a month, paid yearly. 7-day trial",
    guests: "Yes, with a share link",
  },
  {
    name: "SitePing",
    href: "https://github.com/siteping/siteping",
    what: "Marked areas with threads, and a team inbox",
    licence: "Open source, MIT",
    runs: "Your app and database",
    price: "Free, plus your hosting",
    guests: "Yes, with a name and email",
  },
  {
    name: "BugDrop",
    href: "https://github.com/bugdrophq/bugdrop",
    what: "Reports that become GitHub Issues",
    licence: "Open source, MIT",
    runs: "Their free service, or Cloudflare",
    price: "Free",
    guests: "Yes",
  },
  {
    name: "BugPin",
    href: "https://github.com/aranticlabs/bugpin",
    what: "Visual bug reports with an admin console",
    licence: "Open source, AGPL-3.0, with paid extras",
    runs: "Your server",
    price: "Free. Enterprise is €10 per project a month",
    guests: "It seems so. Its docs don't say outright",
  },
  {
    name: "Liveblocks Comments",
    href: "https://liveblocks.io/pricing",
    what: "Building blocks for comments inside your own app",
    licence: "Mostly Apache-2.0. The service is theirs",
    runs: "Their service",
    price: "Free plan. Pro from $25 a month, paid yearly",
    guests: "Depends on what you build",
  },
]

const COLUMNS = [
  ["what", "What it does"],
  ["licence", "Licence"],
  ["runs", "Where it runs"],
  ["price", "Price"],
  ["guests", "Clients without a login"],
] as const

function Compare() {
  return (
    <>
      <p className="mt-6 max-w-prose type-body text-muted-foreground">
        We make Open Website Feedback, so read this with that in mind. The facts come from each product's own site, docs
        or code, checked on {CHECKED}. Something out of date?{" "}
        <ExternalLink href={`${REPO}/issues`}>Tell us</ExternalLink>.
      </p>
      <div
        role="region"
        aria-label="Comparison of website feedback tools"
        // Wider than a phone, so the keyboard has to reach it to scroll.
        tabIndex={0}
        className="mt-8 overflow-x-auto focus-ring"
      >
        <table className="w-full min-w-[60rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b-2 border-foreground align-bottom">
              <th scope="col" className="py-3 pr-6">Tool</th>
              {COLUMNS.map(([key, label]) => (
                <th key={key} scope="col" className="py-3 pr-6">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARE.map((tool) => (
              <tr key={tool.name} className="border-b border-border align-top">
                <th scope="row" className="py-3 pr-6">
                  <TextLink href={tool.href} target="_blank" rel="noreferrer">
                    {tool.name}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </TextLink>
                </th>
                {COLUMNS.map(([key]) => (
                  <td key={key} className="py-3 pr-6">{tool[key]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Part title="Which one to pick">
        <List>
          <li>
            <strong>You want someone else to run it, with Jira or session replay:</strong> Marker.io or BugHerd. Both do
            much more than comments, and some of it is only on their higher plans.
          </li>
          <li>
            <strong>Your team lives in GitHub Issues:</strong> BugDrop. In a public repository, the reports are public too.
          </li>
          <li>
            <strong>You need screen recordings and error logs on your own server:</strong> BugPin.
          </li>
          <li>
            <strong>You have a React app with a database already:</strong> SitePing is the closest to this tool. Try both.
          </li>
          <li>
            <strong>You're building a product where people comment:</strong> Liveblocks.
          </li>
          <li>
            <strong>You're a designer with a prototype and a client:</strong> that's who we made this for. Your AI agent
            can add it, it takes on your site's style, and people discuss right on the page.
          </li>
        </List>
      </Part>
      <Part title="What this tool doesn't do">
        <p>
          It has no session replay, browser logs or video. It doesn't connect to Jira or other trackers, though you can
          copy the comments as Markdown. And you run it yourself, or your AI agent helps you.
        </p>
      </Part>
    </>
  )
}

function SelfHosted() {
  return (
    <>
      <Part title="Two ways to run it">
        <List>
          <li>
            <strong>On Vercel.</strong> The quickest: one button copies the code, creates the project and adds private
            storage. You pay Vercel's usual rates, which stay small for a few reviewers. Its free plan is for
            non-commercial work. <ExternalLink href={SETUP}>Set it up on Vercel</ExternalLink>
          </li>
          <li>
            <strong>On your own server.</strong> One small program, with Docker or Node 20.12 and up. Comments and
            pictures are files in one folder, so there's no database to look after.{" "}
            <ExternalLink href={OWN_SERVER}>Set it up on a server</ExternalLink>
          </li>
        </List>
      </Part>
      <Part title="On a server, with Docker">
        <Steps>
          <Step title="Get the code">
            <CodeBlock
              className="mt-2 min-w-0 text-foreground"
              title="On your server"
              code="git clone https://github.com/rikecatalani/open-website-feedback.git"
            />
          </Step>
          <Step title="List your sites">
            <p>
              Copy <Code>apps/api/deploy/projects.example.json</Code> to <Code>projects.json</Code> in the main folder,
              and put your own sites in it.
            </p>
          </Step>
          <Step title="Set the address and start it">
            <p>
              Put the service's address in <Code>RC_PUBLIC_URL</Code> in <Code>compose.yaml</Code>, then:
            </p>
            <CodeBlock className="mt-2 min-w-0 text-foreground" title="In the main folder" code="docker compose up -d --build" />
          </Step>
          <Step title="Put https in front">
            <p>
              Browsers block an http service on an https site. A web server such as Caddy gets the certificate for you.
            </p>
          </Step>
        </Steps>
      </Part>
      <Part title="Looking after it">
        <List>
          <li>Back up the data folder. It's the only copy of your comments.</li>
          <li>Run one copy at a time. Two on the same folder can lose comments.</li>
          <li>Anyone who can open your page can read its comments. For confidential work, set a passcode first.</li>
          <li>Hosts that run code only per request, with no disk of their own, won't work for the server version.</li>
        </List>
      </Part>
    </>
  )
}

const BODY: Record<GuideSlug, () => ReactNode> = {
  "claude-prototype": ClaudePrototype,
  nextjs: NextJs,
  webflow: Webflow,
  framer: Framer,
  "self-hosted": SelfHosted,
  compare: Compare,
}

export function Guide({ slug }: { slug: GuideSlug }) {
  const guide = GUIDES.find((g) => g.slug === slug)
  if (!guide) return null
  const Body = BODY[slug]
  return (
    <>
      <SkipLink />
      <Header home={false} />
      <main id="main">
        <Wrap className="pt-12 pb-section-half">
          <article className={slug === "compare" ? "" : "max-w-prose"}>
            <h1 className="max-w-3xl type-title">{guide.heading}</h1>
            <p className="mt-6 max-w-prose type-lead">{guide.lead}</p>
            <Body />
            {slug === "compare" || slug === "self-hosted" ? null : (
              <Part title="Make it look like your site">
                <p>
                  With <Code>data-theme="auto"</Code> the comments pick up your fonts, colours and corners. If you have a
                  design system, <ExternalLink href={STYLE}>point the tool at your own tokens</ExternalLink>.
                </p>
              </Part>
            )}
          </article>
          <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-5">
            <a href={import.meta.env.BASE_URL} className={buttonVariants({ size: "lg", motion: "lift" })}>
              Try it on our page
            </a>
            <ExternalLink href={REPO}>View on GitHub</ExternalLink>
          </div>
        </Wrap>
      </main>
      <Footer current={guideHref(slug)} />
    </>
  )
}
