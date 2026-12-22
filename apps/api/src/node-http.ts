import type { IncomingMessage, ServerResponse } from "node:http"
import { LIMITS } from "open-website-feedback-core"

/* Node's http on one side, the handler's Request and Response on the other. Used by the local and the self-hosted server. */

/** Room for the largest picture and a little more. The handler has its own, tighter limits. */
export const MAX_UPLOAD_BYTES = LIMITS.imageBytesMax + 256 * 1024

/** The whole body, or null as soon as it's longer than any request may be. */
function readBody(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on("data", (c: Buffer) => {
      size += c.length
      if (size > MAX_UPLOAD_BYTES) {
        req.removeAllListeners("data")
        req.pause()
        resolve(null)
      } else chunks.push(c)
    })
    req.on("end", () => {
      resolve(Buffer.concat(chunks))
    })
    req.on("error", reject)
  })
}

/** Answers one request with the handler. `prepare` sets the headers the handler trusts, such as the client's address. */
export async function answer(
  req: IncomingMessage,
  res: ServerResponse,
  handle: (request: Request) => Promise<Response>,
  prepare: (headers: Headers) => void
): Promise<void> {
  const method = req.method ?? "GET"
  const body = method === "GET" || method === "HEAD" ? undefined : await readBody(req)
  if (body === null) {
    res.writeHead(413, { Connection: "close" }).end()
    return
  }
  let request: Request
  try {
    const headers = new Headers()
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v)
    prepare(headers)
    request = new Request(new URL(req.url ?? "/", "http://localhost"), { method, headers, body: body?.length ? body : undefined })
  } catch {
    // An address or a method that isn't valid.
    res.writeHead(400).end()
    return
  }
  const response = await handle(request)
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}
