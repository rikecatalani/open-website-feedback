/*
 * The runtime globals core uses. All exist in browsers, Node 20+ and
 * edge runtimes; declared here so core compiles without DOM or Node types.
 */
declare function setTimeout(callback: () => void, ms?: number): unknown
declare function structuredClone<T>(value: T): T
declare function clearTimeout(id: unknown): void

/*
 * The parts of Blob core uses (picture uploads). Browsers, Node 20+ and edge
 * runtimes have it; this declaration only exists while compiling core.
 */
interface Blob {
  readonly size: number
  readonly type: string
  arrayBuffer(): Promise<ArrayBuffer>
}
declare var Blob: {
  prototype: Blob
  new (parts?: (ArrayBuffer | ArrayBufferView | Blob | string)[], options?: { type?: string }): Blob
}
