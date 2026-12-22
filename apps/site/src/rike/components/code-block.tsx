"use client"

import * as React from "react"
import { cn } from "cn"

import { Button } from "@/rike/components/button"
import { CheckIcon, CopyIcon } from "@/rike/icons"
import { Surface } from "@/rike/components/surface"

const enLabels = {
  copy: "Copy",
  copied: "Copied",
  copiedStatus: "Code copied",
}

/**
 * Preformatted code on an inverse surface, with a copy button.
 * Pass the code as a string so the copy matches what is shown.
 */
function CodeBlock({
  className,
  title,
  code,
  labels = enLabels,
  ...props
}: Omit<React.ComponentProps<"figure">, "children"> & {
  title?: React.ReactNode
  code: string
  /** The button text, and what screen readers hear after a copy. Default English. */
  labels?: { copy: string; copied: string; copiedStatus: string }
}) {
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <figure
      data-slot="code-block"
      className={cn("grid gap-3", className)}
      {...props}
    >
      <figcaption className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-semibold">{title}</span>
        <Button size="xs" variant="outline" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? labels.copied : labels.copy}
        </Button>
      </figcaption>
      <Surface
        tone="inverse"
        // Long lines scroll sideways, so the keyboard has to reach it.
        render={<pre tabIndex={0} />}
        className="overflow-x-auto p-4 edge focus-ring"
      >
        <code className="font-mono text-sm leading-relaxed">{code}</code>
      </Surface>
      <span role="status" className="sr-only">
        {copied ? labels.copiedStatus : ""}
      </span>
    </figure>
  )
}

export { CodeBlock }
