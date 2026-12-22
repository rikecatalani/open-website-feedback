import * as React from "react"
import { cn } from "cn"

/** An ordered sequence. The number comes from the list, not the content. */
function Steps({ className, ...props }: React.ComponentProps<"ol">) {
  return (
    <ol
      data-slot="steps"
      className={cn("grid [counter-reset:step]", className)}
      {...props}
    />
  )
}

function Step({
  className,
  title,
  tone = "default",
  children,
  ...props
}: React.ComponentProps<"li"> & {
  title: React.ReactNode
  tone?: "default" | "brand"
}) {
  return (
    <li
      data-slot="step"
      data-tone={tone}
      className={cn(
        "grid grid-cols-[2rem_minmax(0,1fr)] gap-4 border-t border-border py-3 text-sm [counter-increment:step]",
        "before:grid before:size-8 before:place-items-center before:bg-foreground before:font-extrabold before:text-background before:content-[counter(step)]",
        "data-[tone=brand]:before:bg-brand-ink data-[tone=brand]:before:text-white",
        className
      )}
      {...props}
    >
      <div className="grid gap-1">
        <p className="font-semibold">{title}</p>
        {children ? (
          <div className="text-muted-foreground">{children}</div>
        ) : null}
      </div>
    </li>
  )
}

export { Steps, Step }
