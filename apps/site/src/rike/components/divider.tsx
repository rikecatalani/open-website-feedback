import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const dividerVariants = cva("w-full text-foreground", {
  variants: {
    variant: {
      zigzag: "divider-zigzag",
      squiggle: "divider-squiggle",
      line: "h-px bg-border",
    },
  },
  defaultVariants: { variant: "zigzag" },
})

/** Decorative, so assistive technology skips it. */
function Divider({
  className,
  variant = "zigzag",
  ...props
}: Omit<React.ComponentProps<"div">, "children"> &
  VariantProps<typeof dividerVariants>) {
  return (
    <div
      aria-hidden="true"
      data-slot="divider"
      className={cn(dividerVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Divider, dividerVariants }
