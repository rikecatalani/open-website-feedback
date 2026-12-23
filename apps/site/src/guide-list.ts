/** The guide pages: their addresses, and what search results, the footer, the sitemap and llms.txt say about them. */
export const GUIDES = [
  {
    slug: "claude-prototype",
    link: "Prototypes made with Claude",
    title: "Add comments to a prototype made with Claude",
    description:
      "Let clients pin comments on a prototype you made with Claude or Claude Code. No login for them, free and open source. What works with artifacts, and what doesn't.",
    heading: "Comments on a prototype made with Claude",
    lead: "Send your client a link, and let them comment right on the prototype. They type a name, with no account needed.",
  },
  {
    slug: "nextjs",
    link: "Next.js",
    title: "Add website feedback comments to a Next.js site",
    description:
      "Pinned comments on a Next.js site or preview with one script in your root layout. Free, open source, self-hosted, no login for reviewers. Tested with the App Router.",
    heading: "Comments on a Next.js site",
    lead: "One script in your root layout, and people can pin comments on every page.",
  },
  {
    slug: "webflow",
    link: "Webflow",
    title: "Let clients comment on a Webflow site, without a login",
    description:
      "Add pinned client comments to a Webflow staging site with one script tag. Free and open source. Where to paste it, which plans allow it, and what to check.",
    heading: "Client comments on a Webflow site",
    lead: "Paste one tag in your site settings, and clients can pin comments on your staging link.",
  },
  {
    slug: "framer",
    link: "Framer",
    title: "Let clients comment on a Framer site, without a login",
    description:
      "Add pinned client comments to a published Framer site with one script tag. Free and open source. Where to paste it, and why it doesn't show in preview.",
    heading: "Client comments on a Framer site",
    lead: "Paste one tag in your site settings, publish, and clients can pin comments on the page.",
  },
  {
    slug: "self-hosted",
    link: "Self-hosting",
    title: "Self-hosted website feedback tool, free and open source",
    description:
      "Run your own website feedback tool on Vercel, or on any server with Docker or Node. No database, no login for reviewers, and the comments stay with you.",
    heading: "Self-hosted website feedback",
    lead: "Your comments, on your own account or server. Free, open source, and no database to set up.",
  },
  {
    slug: "compare",
    link: "Compare tools",
    title: "Website feedback tools compared: Marker.io, BugHerd, SitePing and more",
    description:
      "An honest comparison of website feedback tools: Marker.io, BugHerd, SitePing, BugDrop, BugPin, Liveblocks and Open Website Feedback. Price, licence and hosting.",
    heading: "Website feedback tools compared",
    lead: "Free and paid, hosted for you or run by you. Here's what each does well, and which to pick.",
  },
] as const

export type GuideSlug = (typeof GUIDES)[number]["slug"]

export const guidePath = (slug: string) => `guides/${slug}/`
export const guideHref = (slug: string) => `${import.meta.env.BASE_URL}${guidePath(slug)}`

/** The guide at an address, or undefined on the main page. */
export const guideAt = (pathname: string) => GUIDES.find((g) => pathname.replace(/\/?$/, "/") === guideHref(g.slug))?.slug
