import { STYLE } from "@/links"
import clinic from "@/media/look-class.webp"
import garden from "@/media/look-garden.webp"
import market from "@/media/look-market.webp"
import { CodeBlock } from "@/rike/components/code-block"
import { ExternalLink, Section, Wrap } from "./frame"

const LOOKS = [
  [
    garden,
    "A cream garden planner site in a serif font with round green buttons. The comment box has the same background, font and green button.",
  ],
  [
    market,
    "A dark blue night market site in a typewriter font with square orange buttons. The comment box is dark blue and square, with an orange button.",
  ],
  [
    clinic,
    "A white class booking site with purple buttons. The comment box is white with a purple button and the same corners.",
  ],
] as const

const TOKENS = `[data-rc-host] {
  --rc-font: var(--your-font);
  --rc-accent: var(--your-primary);
  --rc-accent-fg: var(--your-text-on-primary);
  --rc-radius: var(--your-corner);
}`

export function Match() {
  return (
    <Wrap>
      <Section
        id="style"
        title="It looks like your site"
        description="With the auto theme, comments pick up your page's colours, font, buttons and corners, in light and dark. You don't need a design system."
      >
        <ul className="grid gap-6 sm:grid-cols-3">
          {LOOKS.map(([src, alt]) => (
            <li key={src}>
              <img src={src} alt={alt} width={1200} height={960} loading="lazy" className="block h-auto w-full edge" />
            </li>
          ))}
        </ul>
        <div className="mt-16 grid gap-x-12 gap-y-6 md:grid-cols-2">
          <div>
            <h3 data-comment-target="tokens" className="w-fit pr-12 type-heading text-lg">Have a design system?</h3>
            <p className="mt-2 max-w-prose type-body text-muted-foreground">
              Point the comments at your own tokens and they follow every change you make. Or ask your AI to do it:
              “Make the comments match our design system.”
            </p>
            <p className="mt-4 type-body">
              <ExternalLink href={STYLE}>See everything you can change</ExternalLink>
            </p>
          </div>
          <CodeBlock className="min-w-0" title="In your site's CSS, with the script tag" code={TOKENS} />
        </div>
      </Section>
    </Wrap>
  )
}
