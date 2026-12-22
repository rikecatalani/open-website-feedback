import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cn } from "cn"

/** An inline link. Pass a router link through render. */
function TextLink({
  className,
  render,
  ...props
}: useRender.ComponentProps<"a">) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      {
        className: cn(
          "font-medium text-foreground underline decoration-muted-foreground decoration-2 underline-offset-4 focus-ring motion-fast hover:decoration-foreground",
          className
        ),
      },
      props
    ),
    render,
    state: { slot: "text-link" },
  })
}

export { TextLink }
