import { Button } from "@/rike/components/button"
import { PauseIcon, PlayIcon } from "@/rike/icons"

/** Stops or starts something that moves on its own. */
export function PlayButton({
  playing,
  title,
  className,
  onClick,
}: {
  playing: boolean
  /** What moves, for screen readers. */
  title: string
  className?: string
  onClick: () => void
}) {
  return (
    <Button
      size="icon-xs"
      variant="outline"
      className={className}
      aria-label={`${playing ? "Pause" : "Play"}: ${title}`}
      onClick={onClick}
    >
      {playing ? <PauseIcon /> : <PlayIcon />}
    </Button>
  )
}
