import listPoster from "@/media/list.webp"
import movePoster from "@/media/move.webp"
import placePoster from "@/media/place.webp"
import resolvePoster from "@/media/resolve.webp"
import list from "../../../../docs/media/list.webm"
import move from "../../../../docs/media/move.webm"
import place from "../../../../docs/media/place.webm"
import resolve from "../../../../docs/media/resolve.webm"
import { Clip } from "./clip"
import { Section, Wrap } from "./frame"

const CLIPS = [
  {
    src: place,
    poster: placePoster,
    title: "Leave a comment",
    text: "Click the comment button, then the spot you mean, and type. The pin stays with that part of the page, even when the layout changes.",
    description: "Someone clicks the comment button, moves the pin to the doughnut, clicks and types a comment.",
  },
  {
    src: resolve,
    poster: resolvePoster,
    title: "Discuss and resolve",
    text: "Replies stay on the pin. When you're done, resolve it: the pin leaves the page and the conversation is kept.",
    description: "Someone opens a pin, replies and resolves it. The pin leaves the page.",
  },
  {
    src: move,
    poster: movePoster,
    title: "Move a pin",
    text: "Drag it to a better spot. The whole conversation goes with it.",
    description: "Someone drags a pin to the doughnut. It swings and lands.",
  },
  {
    src: list,
    poster: listPoster,
    title: "See everything in a list",
    text: "The list shows every comment on the page, open and resolved. Copy it into a ticket in one go.",
    description: "Someone opens the page's list of comments.",
  },
]

export function HowItWorks() {
  return (
    <Wrap>
      <Section
        id="how"
        title="How it works"
        description="Four gestures cover almost everything. The clips come from a made-up doughnut shop."
      >
        <ol className="grid gap-x-12 gap-y-16 sm:grid-cols-2">
          {CLIPS.map(({ text, ...clip }, i) => (
            <li key={clip.title} className="grid content-start gap-4">
              <Clip {...clip} />
              <div>
                <h3 className="type-heading text-lg">
                  <span className="text-muted-foreground">{i + 1}. </span>
                  {clip.title}
                </h3>
                <p className="mt-2 type-body text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>
    </Wrap>
  )
}
