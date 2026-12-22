/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Comments API for the demo, e.g. http://localhost:8787/api/v1. Unset: memory adapter. */
  readonly VITE_RC_API?: string
  readonly VITE_RC_KEY?: string
  readonly VITE_RC_POLL_MS?: string
}
