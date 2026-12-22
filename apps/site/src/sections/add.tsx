import { REGISTER, SETUP, OWN_SERVER } from "@/links"
import { CodeBlock } from "@/rike/components/code-block"
import { Surface } from "@/rike/components/surface"
import { Step, Steps } from "@/rike/components/steps"
import { ExternalLink, Section, Wrap } from "./frame"

const ASKS = [
  "Let my client leave comments on this prototype",
  "Make the comments match our design system",
  "What did people say?",
  "Tell Mei we'll do it",
]

const INSTALL = "npx skills add rikecatalani/open-website-feedback"

const TAG = `<script
  src="https://<your-service>/v1/open-website-feedback.js"
  data-project-key="pk_my_prototype"
  data-theme="auto"
  defer
></script>`

export function Add() {
  return (
    <Surface tone="inverse" className="my-section-half py-section-half">
      <Wrap>
        <Section
          id="add"
          title="Ask your AI to add it"
          description="You don't need to write code. You need an AI coding agent, such as Claude Code, Codex or Cursor, and a Vercel account or a server of your own."
        >
          <Steps>
            <Step title="Install the skill">
              <CodeBlock className="mt-2 mb-4 min-w-0 text-foreground" title="Paste this in your terminal" code={INSTALL} />
            </Step>
            <Step title="Open your prototype and ask">
              <p>The first time, it helps you set up your own comment service. After that, just ask:</p>
              <ul data-comment-target="ask" className="my-4 border-y border-border type-lead text-foreground">
                {ASKS.map((ask) => (
                  <li key={ask} className="border-border py-3 not-first:border-t">
                    “{ask}”
                  </li>
                ))}
              </ul>
              <p>It shows you each reply before it goes out under your name.</p>
            </Step>
          </Steps>
        </Section>
        <Section
          id="yourself"
          title="Or add it yourself"
          description="The service is set up once. The other steps are for each site."
        >
          <Steps>
            <Step title="Set up the service">
              <p className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <ExternalLink href={SETUP}>Deploy your own copy to Vercel</ExternalLink>
                <ExternalLink href={OWN_SERVER}>Run it on your own server</ExternalLink>
              </p>
            </Step>
            <Step title="Register your site">
              <ExternalLink href={REGISTER}>Tell the service which site may use it</ExternalLink>
            </Step>
            <Step title="Add the script tag to your pages">
              <CodeBlock className="mt-2 min-w-0 text-foreground" title="On any site" code={TAG} />
            </Step>
          </Steps>
        </Section>
      </Wrap>
    </Surface>
  )
}
