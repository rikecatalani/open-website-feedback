import "open-website-feedback/styles.css"
import { ReviewComments, createMemoryAdapter } from "open-website-feedback"
import { createRoot } from "react-dom/client"

/*
 * Not part of the built site. scripts/render-media.mjs opens this page to take
 * the site's pictures: three made-up sites that the comment
 * tool (theme="auto") takes its look from. ?show=garden | market | class
 */
const SITES = {
  garden: { title: "Garden planner", text: "Plan your beds, month by month.", button: "Plan a bed", who: "Ana Lima", says: "Can we say “Start planning” here?" },
  market: { title: "Night market", text: "Food by the river, every Friday from six.", button: "See the stalls", who: "Tom Becker", says: "Love this. Could it show tonight's times?" },
  class: { title: "Book a class", text: "Small groups, all levels, mornings and evenings.", button: "Pick a time", who: "Mei Chen", says: "Is this the first thing people should press?" },
}

function Site({ name }: { name: keyof typeof SITES }) {
  const site = SITES[name]
  const at = new Date(Date.now() - 12 * 60_000).toISOString()
  const id = `thr_example${"1".padStart(23, "0")}`
  const guest = String(Object.keys(SITES).indexOf(name) + 1).padStart(31, "0")
  const adapter = createMemoryAdapter({
    initial: [
      {
        id,
        pageKey: "/studio",
        pageUrl: window.location.href,
        resolved: false,
        createdAt: at,
        updatedAt: at,
        anchor: { selectors: ['[data-comment-target="button"]'], stable: true, x: 0.85, y: 0.5, pageX: 0, pageY: 0, viewportWidth: 600, label: site.button },
        comments: [{ id: `cmt_example${"1".padStart(23, "0")}`, threadId: id, body: site.says, createdAt: at, author: { id: `guest_a${guest}`, name: site.who } }],
      },
    ],
  })
  return (
    <>
      <main className={`site ${name}`}>
        <h1>{site.title}</h1>
        <p>{site.text}</p>
        <button data-comment-target="button">{site.button}</button>
      </main>
      <ReviewComments adapter={adapter} pageKey="/studio" theme="auto" />
    </>
  )
}

const show = new URLSearchParams(window.location.search).get("show")
const root = document.getElementById("root")
if (!root) throw new Error("No #root element")
if (!show || !(show in SITES)) throw new Error("Add ?show=garden, market or class")
createRoot(root).render(<Site name={show as keyof typeof SITES} />)
