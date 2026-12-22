"use client"

import * as React from "react"
import { CommentScene, type CommentStep, type IllustrationProps } from "@/rike/illustrations"

/** How long each step stays before it turns into the next. */
const STEP_MS = 2600

/**
 * Comment, CommentCollaborate and CommentResolve in a loop, each turning
 * into the next: the bubble becomes an element, pins arrive, lift off, the
 * work runs on. With reduced motion it stays on the first step.
 */
function CommentStory(props: IllustrationProps) {
  const [step, setStep] = React.useState<CommentStep>(0)
  React.useEffect(() => {
    if (
      props.still ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return
    const id = window.setInterval(() => {
      setStep((s: CommentStep) => ((s + 1) % 3) as CommentStep)
    }, STEP_MS)
    return () => {
      window.clearInterval(id)
    }
  }, [props.still])
  return <CommentScene step={step} loop={false} {...props} />
}

export { CommentStory }
