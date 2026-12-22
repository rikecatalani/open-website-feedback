import { Section, Wrap } from "./frame"

/** Also used for the page's structured data (scripts/prerender.mjs), so keep the answers plain text. */
export const QUESTIONS = [
  {
    q: "Who can comment?",
    a: "Anyone who can open the page can read and write comments. They type a name once. For confidential work, set a passcode before the site goes live: run pnpm hash:passcode in your copy of the code and add the result to the site's entry in your service. Your AI agent can guide you.",
  },
  {
    q: "Where do comments live?",
    a: "With you: in private storage in your own Vercel account, or on your own server. There's no shared service.",
  },
  {
    q: "What does it cost?",
    a: "The tool is free. You pay only for where the comment service runs. Vercel is the quickest, at its usual rates: little for a few reviewers, and its free plan is for non-commercial work. Or use any server with Node or Docker.",
  },
  {
    q: "Can people add screenshots?",
    a: "Yes, up to four per comment. Location data is removed before they're sent.",
  },
  {
    q: "Which sites does it work on?",
    a: "Any site where you can add a script tag, on any host, not only Vercel: plain HTML, React, Next.js, Webflow, Framer and more.",
  },
  {
    q: "Integrate with your AI agents",
    a: "They can send replies for you, signed with your name. The tool refuses comments signed by an AI, so we keep ourselves accountable.",
  },
]

export function Questions() {
  return (
    <Wrap>
      <Section id="questions" title="FAQ">
        <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2">
          {QUESTIONS.map(({ q, a }) => (
            <div key={q} className="border-t border-border pt-6">
              <dt className="type-heading text-lg">{q}</dt>
              <dd className="mt-2 type-body text-muted-foreground">{a}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </Wrap>
  )
}
