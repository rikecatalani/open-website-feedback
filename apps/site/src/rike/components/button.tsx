import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Variant and size names match shadcn, so components added later still fit.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-none font-medium whitespace-nowrap underline-offset-4 focus-ring motion-fast select-none disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground edge",
        outline: "bg-background text-foreground edge aria-expanded:bg-muted",
        secondary:
          "bg-secondary text-secondary-foreground hover:underline hover:edge aria-expanded:edge",
        ghost:
          "text-foreground hover:bg-muted hover:underline active:bg-foreground/10 aria-expanded:bg-muted",
        destructive: "bg-destructive text-background",
        link: "text-foreground underline decoration-2 hover:decoration-4",
      },
      /*
       * How the button answers hover and press. "calm" (the default) only
       * changes colour and underlines the label. "lift" raises the edge on
       * hover and presses it down: keep it for the one main action of a page
       * or section. Ghost, secondary and link buttons are always calm.
       */
      motion: {
        calm: "",
        lift: "",
      },
      size: {
        default: "h-12 gap-2 px-8 text-base",
        xs: "h-8 gap-1 px-3 text-sm [&_svg:not([class*='size-'])]:size-4",
        sm: "h-10 gap-1.5 px-5 text-sm [&_svg:not([class*='size-'])]:size-4",
        lg: "h-14 gap-2 px-10 text-lg",
        icon: "size-12",
        "icon-xs": "size-8 [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-10",
        "icon-lg": "size-14",
      },
    },
    compoundVariants: [
      {
        variant: "default",
        motion: "calm",
        class: "hover:bg-primary/85 hover:underline active:bg-primary/70",
      },
      {
        variant: "outline",
        motion: "calm",
        class: "hover:bg-muted hover:underline active:bg-foreground/10",
      },
      {
        variant: "destructive",
        motion: "calm",
        class: "hover:bg-destructive/90 hover:underline active:bg-destructive/80",
      },
      {
        variant: "default",
        motion: "lift",
        class:
          "hover:bg-background hover:text-foreground hover:underline hover:edge-raised active:edge-pressed",
      },
      {
        variant: ["outline", "destructive"],
        motion: "lift",
        class: "hover:underline hover:edge-raised active:edge-pressed",
      },
    ],
    defaultVariants: {
      variant: "default",
      motion: "calm",
      size: "default",
    },
  }
)

/**
 * Use for actions. For navigation, put buttonVariants() on an <a>.
 * motion="lift" only for the one main action of a page or section.
 */
function Button({
  className,
  variant = "default",
  motion = "calm",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  // Icon buttons always stay calm: they sit in toolbars and repeat.
  const calmOnly = typeof size === "string" && size.startsWith("icon")
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, motion: calmOnly ? "calm" : motion, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
