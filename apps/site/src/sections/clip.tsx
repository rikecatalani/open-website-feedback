import { useEffect, useRef, useState } from "react"
import { PlayButton } from "./play-button"

/** A silent looping clip. Plays while it's on screen; with reduced motion, only when asked. */
export function Clip({
  src,
  poster,
  title,
  description,
}: {
  src: string
  poster: string
  title: string
  /** What happens in the clip, for screen readers. */
  description: string
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  // Once someone presses Pause, scrolling doesn't start it again.
  const stopped = useRef(false)

  useEffect(() => {
    const el = video.current
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !stopped.current) el.play().catch(() => undefined)
        else el.pause()
      },
      { threshold: 0.4 }
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <div className="relative bg-muted edge">
      <video
        ref={video}
        src={src}
        poster={poster}
        muted
        loop
        playsInline
        preload="none"
        aria-label={description}
        className="block aspect-[8/5] w-full object-cover"
        onPlay={() => {
          setPlaying(true)
        }}
        onPause={() => {
          setPlaying(false)
        }}
      />
      <PlayButton
        playing={playing}
        title={title}
        className="absolute bottom-3 left-3"
        onClick={() => {
          stopped.current = playing
          if (playing) video.current?.pause()
          else video.current?.play().catch(() => undefined)
        }}
      />
    </div>
  )
}
