import { REPO } from "@/links"
import { CommentStory } from "@/rike/comment-story"
import { buttonVariants } from "@/rike/components/button"
import { SpringDownIcon } from "@/rike/icons"
import { ExternalLink, Wrap } from "./frame"
import { Together } from "./together"

/** The tool's pin, big, standing on the line. Its initials are drawn in CSS, so the title stays two words. */
function HeadlinePin() {
  return (
    <span aria-hidden="true" className="headline-pin relative ml-[0.22em] inline-block">
      <svg viewBox="-26 -81 52 88" className="block h-[0.98em] w-auto fill-brand-ink">
        <path d="M-26 -81h52v52h-24v22h5v14h-14v-14h5v-22h-24Z" />
      </svg>
    </span>
  )
}

export function Hero() {
  return (
    // The scene's pins come in from beyond the screen's edge: that must not make the page scroll sideways.
    <section aria-labelledby="hero-title" className="overflow-x-clip">
      <Wrap className="grid items-center gap-8 pt-8 pb-section-half lg:grid-cols-2 lg:gap-16 lg:pt-12">
        <div>
          <CommentStory className="hidden size-24 lg:block" />
          <h1 id="hero-title" data-comment-target="headline" className="w-fit type-title lg:mt-8">
            <span className="block">Comment</span> <span className="block">
              here.
              <HeadlinePin />
            </span>
          </h1>
          <p className="mt-4 max-w-prose type-lead">
            Let your clients pin comments.
          </p>
          <p className="mt-4 max-w-prose type-body text-muted-foreground">
            Free, open-source and easy to include in any project, prototype or live website. No login required.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-5">
            <a href="#add" className={buttonVariants({ size: "lg", motion: "lift" })}>
              Add it to your site <SpringDownIcon />
            </a>
            <ExternalLink href={REPO}>View on GitHub</ExternalLink>
          </div>
          <p className="mt-6 type-caption text-muted-foreground">
            Your site can be on any host. Comments stay in your own Vercel account or on your own server.
          </p>
        </div>
        {/* First on phones, so it shows without scrolling. */}
        <Together className="order-first mx-auto w-full max-w-md lg:order-none lg:max-w-xl" />
      </Wrap>
    </section>
  )
}
