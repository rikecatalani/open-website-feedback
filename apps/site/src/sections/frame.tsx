import type { ReactNode } from "react"
import { cn } from "cn"
import { GUIDES, guideHref } from "@/guide-list"
import { REPO } from "@/links"
import { Divider } from "@/rike/components/divider"
import { TextLink } from "@/rike/components/text-link"
import { ExternalLinkIcon } from "@/rike/icons"

/** The page's width and side margins. */
export function Wrap({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-page px-gutter", className)}>{children}</div>
}

/** Every section: its title and a line about it on the left, the rest beside it. */
export function Section({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid gap-8 py-section-half lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-16"
    >
      <div>
        <h2 id={`${id}-title`} data-comment-target={id} className="type-heading">
          {title}
        </h2>
        {description ? <p className="mt-3 max-w-prose type-body text-muted-foreground">{description}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/** A link that leaves the page. It opens a new tab, so comments people are leaving here stay open. */
export function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <TextLink href={href} target="_blank" rel="noreferrer" className={cn("inline-flex items-center gap-1.5", className)}>
      {children}
      <span className="sr-only">(opens in a new tab)</span>
      <ExternalLinkIcon className="size-4" />
    </TextLink>
  )
}

const NAV = [
  ["#how", "How it works"],
  ["#style", "Your style"],
  ["#add", "Add it"],
] as const

export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus-ring focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-10 focus:bg-background focus:p-4"
    >
      Skip to content
    </a>
  )
}

/** On the main page (`home`) the links move down it; from a guide they lead back to it. */
export function Header({ home = true }: { home?: boolean }) {
  return (
    <header>
      <Wrap className="pt-6">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-3">
          <a
            href={import.meta.env.BASE_URL}
            className="inline-flex h-8 items-center bg-foreground px-2.5 text-sm font-extrabold text-background decoration-2 underline-offset-4 focus-ring hover:underline"
          >
            Open Website Feedback
          </a>
          <nav aria-label="Main">
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {NAV.map(([href, label]) => (
                <li key={href}>
                  <TextLink href={home ? href : `${import.meta.env.BASE_URL}${href}`} className="inline-flex min-h-11 items-center text-sm">
                    {label}
                  </TextLink>
                </li>
              ))}
              <li>
                <ExternalLink href={REPO} className="min-h-11 text-sm">
                  GitHub
                </ExternalLink>
              </li>
            </ul>
          </nav>
        </div>
        <Divider className="mt-4" />
      </Wrap>
    </header>
  )
}

/** `current`: the address of the guide being read, if any. */
export function Footer({ current }: { current?: string }) {
  return (
    <footer>
      {/* Room at the end for the comment buttons, which sit over the bottom of the screen. */}
      <Wrap className="pb-24">
        <Divider />
        <nav aria-labelledby="guides-title" className="mt-6 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
          <h2 id="guides-title" className="font-extrabold">Guides</h2>
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {GUIDES.map(({ slug, link }) => (
              <li key={slug}>
                <TextLink
                  href={guideHref(slug)}
                  aria-current={guideHref(slug) === current ? "page" : undefined}
                  className="inline-flex min-h-11 items-center"
                >
                  {link}
                </TextLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-10 gap-y-3 text-sm">
          <p>Made by Rike Catalani. The comment tool is free under the MIT licence.</p>
          <ExternalLink href={REPO} className="min-h-11">
            GitHub
          </ExternalLink>
        </div>
      </Wrap>
    </footer>
  )
}
