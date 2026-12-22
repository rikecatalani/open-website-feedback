import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cn } from "cn"

type SurfaceTheme = "rike"
type SurfaceTone = "default" | "inverse"

/**
 * Sets the theme and tone for everything inside it. Leave theme out to keep
 * the parent's. Always sets data-surface, which the tokens need to resolve.
 */
function Surface({
  className,
  render,
  theme,
  tone = "default",
  ...props
}: useRender.ComponentProps<"div"> & {
  theme?: SurfaceTheme
  tone?: SurfaceTone
}) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      { className: cn("bg-background text-foreground", className) },
      props
    ),
    render,
    state: { slot: "surface", theme, surface: tone },
  })
}

export { Surface, type SurfaceTheme, type SurfaceTone }
