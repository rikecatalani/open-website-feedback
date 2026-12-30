// After `vite build`: writes the main page and each guide with their content, so they read
// without JavaScript, and adds what search engines, link previews and AI
// assistants use. Addresses need the site's own: SITE_URL, or Vercel's
// production address. Without one (a local build) they're left out.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"

const at = (path) => fileURLToPath(new URL(path, import.meta.url))
const { html, GUIDES, guidePath, QUESTIONS } = await import(pathToFileURL(at("../dist-ssr/prerender.js")).href)

const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
const site = (process.env.SITE_URL || (vercel ? `https://${vercel}` : "")).replace(/\/+$/, "")
if (site && !/^https?:\/\/[^\s"<>?#]+$/.test(site)) throw new Error(`SITE_URL should look like https://example.com or https://example.com/folder, not ${site}`)

const page = readFileSync(at("../dist/index.html"), "utf8")
const title = /<title>(.*?)<\/title>/.exec(page)?.[1]
const description = /name="description" content="(.*?)"/.exec(page)?.[1]
if (!title || !description) throw new Error("index.html has no title or description")

const data = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Open Website Feedback",
    description,
    applicationCategory: "DesignApplication",
    operatingSystem: "Any",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    license: "https://opensource.org/license/mit",
    sameAs: "https://github.com/rikecatalani/open-website-feedback",
    author: { "@type": "Person", name: "Rike Catalani" },
    ...(site ? { url: `${site}/` } : {}),
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: QUESTIONS.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  },
]
const share = (title, description, address, type) => [
  `<meta property="og:type" content="${type}" />`,
  `<meta property="og:site_name" content="Open Website Feedback" />`,
  `<meta property="og:title" content="${title}" />`,
  `<meta property="og:description" content="${description}" />`,
  `<meta name="twitter:card" content="summary_large_image" />`,
  ...(site
    ? [
        `<link rel="canonical" href="${address}" />`,
        `<meta property="og:url" content="${address}" />`,
        `<meta property="og:image" content="${site}/social.png" />`,
        `<meta property="og:image:width" content="2560" />`,
        `<meta property="og:image:height" content="1280" />`,
        `<meta property="og:image:alt" content="Open Website Feedback. Comment here: a doughnut with three people's comment pins, each with a short conversation." />`,
      ]
    : []),
]
const jsonLd = (d) => `<script type="application/ld+json">${JSON.stringify(d).replaceAll("<", "\\u003c")}</script>`

/** Writes one page. Functions as replacements: "$" in the content stays as it is. */
function write(file, head, content) {
  const built = page.replace("<!--head-->", () => head.join("\n    ")).replace("<!--app-->", () => content)
  if (!built.includes("<h1") || built.includes("<!--app-->")) throw new Error(`The content of ${file} wasn't added`)
  writeFileSync(at(`../dist/${file}`), built)
  return built
}
// What people see when the link is shared: shorter than the search text, in the page's own words.
const shared = {
  title: "Open Website Feedback: pin comments on any website",
  description: "Let your clients pin comments on a prototype or live website. Free, open-source and easy to include in any project. No login required.",
}
write("index.html", [...share(shared.title, shared.description, `${site}/`, "website"), ...data.map(jsonLd)], html())

for (const guide of GUIDES) {
  const address = `${site}/${guidePath(guide.slug)}`
  const about = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: guide.title,
    description: guide.description,
    inLanguage: "en-GB",
    author: { "@type": "Person", name: "Rike Catalani" },
    ...(site ? { url: address, image: `${site}/social.png` } : {}),
  }
  mkdirSync(at(`../dist/${guidePath(guide.slug)}`), { recursive: true })
  const file = `${guidePath(guide.slug)}index.html`
  const built = write(file, [...share(guide.title, guide.description, address, "article"), jsonLd(about)], html(guide.slug))
  const own = built
    .replace(`<title>${title}</title>`, () => `<title>${guide.title}</title>`)
    .replace(`name="description" content="${description}"`, () => `name="description" content="${guide.description}"`)
  if (!own.includes(`<title>${guide.title}`)) throw new Error(`${file} has the wrong title`)
  writeFileSync(at(`../dist/${file}`), own)
}
copyFileSync(at("../../../docs/media/social.png"), at("../dist/social.png"))

writeFileSync(
  at("../dist/llms.txt"),
  `# Open Website Feedback

> ${description}

Reviewers click a spot on the page and type a comment. The pin stays with that part of the page. Comments can be replied to, moved, resolved and copied as Markdown.

## Use it

- [Source and setup](https://github.com/rikecatalani/open-website-feedback): run your own copy of the comment service, on Vercel or any server with Node or Docker, then add one script tag or the React component.
- Skill for AI coding agents (Claude Code, Codex, Cursor and others): \`npx skills add rikecatalani/open-website-feedback\`. It adds the tool to a project, matches its style, and reads and answers comments.

## Guides

${GUIDES.map((g) => `- ${site ? `[${g.title}](${site}/${guidePath(g.slug)})` : g.title}: ${g.description}`).join("\n")}

## Questions

${QUESTIONS.map(({ q, a }) => `- ${q} ${a}`).join("\n")}
`
)
// Crawlers only read robots.txt at the top of an address, so a site in a folder has none.
if (!site || new URL(site).pathname === "/")
  writeFileSync(at("../dist/robots.txt"), `User-agent: *\nAllow: /\n${site ? `\nSitemap: ${site}/sitemap.xml\n` : ""}`)
if (site)
  writeFileSync(
    at("../dist/sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["", ...GUIDES.map((g) => guidePath(g.slug))].map((path) => `<url><loc>${site}/${path}</loc></url>`).join("")}</urlset>\n`
  )
rmSync(at("../dist-ssr"), { recursive: true })
console.log(`Prerendered${site ? ` for ${site}` : " without a site address (set SITE_URL for the canonical link and share picture)"}`)
