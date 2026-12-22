import { mkdir, open, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join, relative, sep } from "node:path"
import { etagFor, WriteConflictError, type ByteFiles, type Files } from "./files.js"

/*
 * Files in a folder on disk, for your own server (self-host.ts) and for
 * running the API on a laptop. Same layout as Blob. Compare-and-swap is safe
 * within one process: each path has a lock, so the ETag check and the write
 * can't interleave. Two processes on one folder could lose a comment, so run one.
 */
export function createDiskFiles(root: string): Files & ByteFiles {
  const locks = new Map<string, Promise<unknown>>()

  function withLock<T>(path: string, fn: () => Promise<T>): Promise<T> {
    const prev = locks.get(path) ?? Promise.resolve()
    const next = prev.then(fn, fn)
    const settled = next
      .catch(() => undefined)
      .then(() => {
        // The last one out forgets the lock.
        if (locks.get(path) === settled) locks.delete(path)
      })
    locks.set(path, settled)
    return next
  }

  function full(path: string): string {
    const p = join(root, path)
    if (relative(root, p).startsWith("..")) throw new Error("Path outside the data folder")
    return p
  }

  async function readText(path: string): Promise<string | null> {
    try {
      return await readFile(full(path), "utf8")
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null
      throw err
    }
  }

  return {
    async read(path, options) {
      const text = await readText(path)
      if (text === null) return null
      const etag = await etagFor(text)
      if (options?.ifNoneMatch === etag) return { notModified: true, etag }
      return { notModified: false, text, etag }
    },

    write(path, text, { ifMatch }) {
      return withLock(path, async () => {
        const current = await readText(path)
        const currentTag = current === null ? null : await etagFor(current)
        if (ifMatch === null ? current !== null : currentTag !== ifMatch) throw new WriteConflictError(path)
        const target = full(path)
        await mkdir(dirname(target), { recursive: true })
        // Write then rename, so a reader never sees half a file.
        const tmp = `${target}.${String(process.pid)}.${String(Date.now())}.tmp`
        try {
          const file = await open(tmp, "w")
          try {
            await file.writeFile(text, "utf8")
            // On the disk before it takes the old file's place, so a power cut can't leave an empty one.
            await file.sync()
          } finally {
            await file.close()
          }
          await rename(tmp, target)
        } catch (err) {
          await rm(tmp, { force: true })
          throw err
        }
        return etagFor(text)
      })
    },

    // Pictures: the bytes at the path, the content type beside it in "<path>.type".
    async putBytes(path, bytes, contentType) {
      const target = full(path)
      await mkdir(dirname(target), { recursive: true })
      try {
        // "wx": create only, so an existing picture is never replaced.
        await writeFile(target, bytes, { flag: "wx" })
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new WriteConflictError(path)
        throw err
      }
      // Only after the bytes are ours, so a lost race never changes another picture's type.
      // A reader in between gets application/octet-stream, which the API doesn't serve as a picture.
      await writeFile(`${target}.type`, contentType, "utf8")
    },

    async getBytes(path) {
      try {
        const bytes = new Uint8Array(await readFile(full(path)))
        const contentType = await readFile(`${full(path)}.type`, "utf8").catch(() => "application/octet-stream")
        return { bytes, contentType }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null
        throw err
      }
    },

    async list(prefix) {
      const dir = full(prefix.endsWith("/") ? prefix : dirname(prefix))
      try {
        const names = await readdir(dir, { recursive: true })
        return names
          .filter((n) => n.endsWith(".json"))
          .map((n) => relative(root, join(dir, n)).split(sep).join("/"))
          .filter((p) => p.startsWith(prefix))
          .sort()
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return []
        throw err
      }
    },
  }
}
