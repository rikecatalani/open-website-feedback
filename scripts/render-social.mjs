// Takes the share picture (docs/media/social.png, 2560×1280) of the promo page's own hero, so it
// always matches the page. Build and serve the site first:
//
//   pnpm --filter "open-website-feedback-site..." build
//   pnpm --filter open-website-feedback-site preview
//   node scripts/render-social.mjs
//
// With reduced motion the hero rests on its fullest moment: three pins and their open comments.
import { chromium } from "@playwright/test"
import { fileURLToPath } from "node:url"

const SITE = process.env.SITE_PREVIEW ?? "http://localhost:5180/"
const browser = await chromium.launch()
const page = await browser.newPage({
  viewport: { width: 1280, height: 640 },
  deviceScaleFactor: 2,
  reducedMotion: "reduce",
})
// The page's own comments stay out of the picture.
await page.goto(`${SITE}?comments=off`)
await page.addStyleTag({
  content: `
    header, footer, main > :not(section:first-child), #hero-title ~ div, #hero-title ~ p ~ p { display: none !important }
    html { overflow: hidden }
    main > section:first-child > div {
      height: 640px; padding: 0 56px !important; gap: 24px !important; grid-template-columns: 560px 1fr !important;
    }
    #hero-title { margin-top: 40px !important; font-size: 104px !important }
    #hero-title + p { margin-top: 28px !important; font-size: 25px !important; line-height: 1.45 !important }
  `,
})
// The name, as in the page's header, takes the place of the drawing above the title.
await page.evaluate(() => {
  const name = document.querySelector("header a")
  const title = document.querySelector("#hero-title")
  if (!name || !title?.previousElementSibling) throw new Error("The page's name or title has moved")
  title.previousElementSibling.replaceWith(name)
})
await page.evaluate(() => document.fonts.ready)
await page.waitForTimeout(500)
await page.screenshot({ path: fileURLToPath(new URL("../docs/media/social.png", import.meta.url)) })
await browser.close()
