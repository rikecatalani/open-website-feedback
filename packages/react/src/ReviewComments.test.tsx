import { CommentsError, createMemoryAdapter, isImageType } from "open-website-feedback-core"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ReviewComments } from "./ReviewComments.js"

// jsdom has no canvas, so the real downscale refuses every picture (prepare-picture.test.ts):
// here pictures of an accepted type pass through as they are.
vi.mock("./prepare-picture.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./prepare-picture.js")>()
  return {
    ...actual,
    preparePicture: (file: Blob) => (isImageType(file.type) ? Promise.resolve(file) : Promise.reject(new actual.PictureError("wrong_type"))),
  }
})

/** The text of every status region in an element. */
function statuses(el: HTMLElement): string {
  return within(el)
    .getAllByRole("status")
    .map((s) => s.textContent)
    .join(" | ")
}

function setup() {
  const adapter = createMemoryAdapter()
  const user = userEvent.setup()
  render(
    <>
      <main>
        <h1 id="title">Order summary</h1>
        <a href="#nowhere">A link on the page</a>
      </main>
      <ReviewComments adapter={adapter} transport={adapter.transport} pageKey="/demo" />
    </>
  )
  return { adapter, user }
}

describe("ReviewComments", () => {
  it("adds a comment by clicking the page, asking for a name once", async () => {
    const { adapter, user } = setup()
    await user.click(await screen.findByRole("button", { name: "Add comment" }))
    await user.click(screen.getByText("Order summary"))

    const dialog = await screen.findByRole("dialog", { name: "New comment" })
    await user.type(within(dialog).getByLabelText("Your name"), "Ana")
    await user.type(within(dialog).getByLabelText("Comment"), "Title is too small")
    await user.click(within(dialog).getByRole("button", { name: "Post" }))

    const all = adapter.all()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ pageKey: "/demo", anchor: { selectors: ["#title", expect.any(String)], label: "Order summary" } })
    expect(all[0]?.comments[0]).toMatchObject({ body: "Title is too small", author: { name: "Ana" } })

    // The new thread opens; replying doesn't ask for the name again.
    const thread = await screen.findByRole("dialog", { name: "Comment by Ana" })
    expect(within(thread).queryByLabelText("Your name")).toBeNull()
    // A new pin shows only the author's initials.
    const pin = screen.getByRole("button", { name: /^Comment by Ana/ })
    expect(pin.textContent).toBe("A")
    await user.type(within(thread).getByLabelText("Reply"), "Agreed")
    await user.click(within(thread).getByRole("button", { name: "Reply" }))
    expect(adapter.all()[0]?.comments.map((c) => c.body)).toEqual(["Title is too small", "Agreed"])
    // After a reply the pin also shows how many comments the thread has.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Comment by Ana.*1 reply/ }).querySelector(".rc-pin-count")?.textContent).toBe("2")
    })
  })

  it("doesn't follow page links while placing, and Escape cancels", async () => {
    const { user } = setup()
    await user.click(await screen.findByRole("button", { name: "Add comment" }))
    await user.click(screen.getByText("A link on the page"))
    expect(window.location.hash).not.toBe("#nowhere")
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.getByRole("button", { name: "Add comment" })).toHaveAttribute("aria-pressed", "false")
  })

  it("lists, resolves and reopens threads in the sidebar", async () => {
    const { adapter, user } = setup()
    await act(async () => {
      await adapter.createThread({
        pageKey: "/demo",
        pageUrl: "http://localhost/demo",
        anchor: { selectors: ["#title"], stable: true, x: 0.5, y: 0.5, pageX: 10, pageY: 10, viewportWidth: 1024 },
        body: "Existing note",
        author: { id: "guest_x", name: "Test Reviewer (QA)" },
      })
    })
    await user.click(screen.getByRole("button", { name: /Comments on this page/ }))
    const list = await screen.findByRole("complementary", { name: "Comments on this page" })
    const item = await within(list).findByRole("button", { name: /^Test Reviewer \(QA\).*Existing note/ })
    expect(item.querySelector(".rc-thread-initials")?.textContent).toBe("TR")
    await user.click(item)

    const thread = await screen.findByRole("dialog", { name: "Comment by Test Reviewer (QA)" })
    await user.click(within(thread).getByRole("button", { name: "Resolve" }))
    expect(adapter.all()[0]?.resolved).toBe(true)
    // The thread closes and a notice offers Undo.
    expect(await within(list).findByRole("button", { name: "Show resolved (1)" })).toBeTruthy()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(await screen.findByText("Comment resolved.")).toBeTruthy()
    await user.click(await screen.findByRole("button", { name: "Undo" }))
    await waitFor(() => {
      expect(adapter.all()[0]?.resolved).toBe(false)
    })
  })

  it("moves a pin without dragging (Move pin, then click the new spot)", async () => {
    const { adapter, user } = setup()
    await act(async () => {
      await adapter.createThread({
        pageKey: "/demo",
        pageUrl: "",
        anchor: { selectors: ["#title"], stable: true, x: 0.5, y: 0.5, pageX: 10, pageY: 10, viewportWidth: 1024 },
        body: "Move me",
        author: { id: "guest_x", name: "Ben" },
      })
    })
    await user.click(screen.getByRole("button", { name: /Comments on this page/ }))
    await user.click(await screen.findByRole("button", { name: /^Ben.*Move me/ }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Move pin" }))
    await user.click(screen.getByText("A link on the page"))
    await waitFor(() => {
      expect(adapter.all()[0]?.anchor.label).toBe("A link on the page")
    })
  })

  it("returns focus to Add comment when a draft is cancelled", async () => {
    const { user } = setup()
    await user.click(await screen.findByRole("button", { name: "Add comment" }))
    await user.click(screen.getByText("Order summary"))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add comment" }))
    })
  })

  it("shows a retry when comments can't load", async () => {
    const adapter = createMemoryAdapter()
    adapter.listThreads = () => Promise.reject(new Error("offline"))
    render(<ReviewComments adapter={adapter} pageKey="/demo" />)
    expect(await screen.findByRole("alert")).toHaveTextContent("Comments couldn't load.")
  })

  it("asks for the passcode and loads comments after the right one", async () => {
    const adapter = createMemoryAdapter()
    let unlocked = false
    const list = adapter.listThreads.bind(adapter)
    adapter.listThreads = (q) => (unlocked ? list(q) : Promise.reject(new CommentsError("passcode_required", "Needs a passcode")))
    const locked = Object.assign(adapter, {
      unlock: (pw: string) => {
        if (pw !== "right") return Promise.reject(new CommentsError("wrong_passcode", "Wrong"))
        unlocked = true
        return Promise.resolve()
      },
    })
    const user = userEvent.setup()
    render(<ReviewComments adapter={locked} transport={adapter.transport} pageKey="/demo" />)
    await user.click(await screen.findByRole("button", { name: "Enter passcode" }))
    const field = await screen.findByLabelText("Passcode")
    await user.type(field, "wrong{Enter}")
    expect(await screen.findByText(/That passcode isn't right/)).toBeInTheDocument()
    await user.clear(field)
    await user.type(field, "right{Enter}")
    expect(await screen.findByText(/No comments on this page yet/)).toBeInTheDocument()
  })

  it("moves between toolbar buttons with arrow keys", async () => {
    const { user } = setup()
    const add = await screen.findByRole("button", { name: "Add comment" })
    await user.tab()
    await user.tab()
    expect(document.activeElement).toBe(add)
    await user.keyboard("{ArrowRight}")
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hide pins" }))
  })

  describe("pictures", () => {
    // jsdom has no object URLs: pictures are shown via fake ones.
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
    let made = 0
    let revoked = 0
    beforeEach(() => {
      URL.createObjectURL = () => `blob:test/${String(++made)}`
      URL.revokeObjectURL = () => {
        revoked++
      }
    })
    afterEach(() => {
      // Unmount first: unmounting frees the pictures' URLs.
      cleanup()
      URL.createObjectURL = original.create
      URL.revokeObjectURL = original.revoke
    })

    function pngFile(name = "shot.png") {
      const b = new Uint8Array(24)
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 40, 0, 0, 0, 30])
      return new File([b], name, { type: "image/png" })
    }

    async function openComposer(user: ReturnType<typeof userEvent.setup>) {
      await user.click(await screen.findByRole("button", { name: "Add comment" }))
      await user.click(screen.getByText("Order summary"))
      return screen.findByRole("dialog", { name: "New comment" })
    }

    it("offers Add picture with a labelled file input that takes PNG, JPEG and WebP", async () => {
      const { user } = setup()
      const dialog = await openComposer(user)
      expect(within(dialog).getByRole("button", { name: "Add picture" })).toBeInTheDocument()
      const input = within(dialog).getByLabelText("Choose pictures")
      expect(input).toHaveAttribute("type", "file")
      expect(input).toHaveAttribute("accept", "image/webp,image/png,image/jpeg")
      expect(input).toHaveAttribute("tabindex", "-1")
    })

    it("posts a picture with a description and no text, and shows it in the thread", async () => {
      const { adapter, user } = setup()
      const dialog = await openComposer(user)
      await user.type(within(dialog).getByLabelText("Your name"), "Ana")
      await user.upload(within(dialog).getByLabelText("Choose pictures"), pngFile())
      const description = await within(dialog).findByLabelText("Description of picture")
      expect(description).toHaveAttribute("placeholder", "Describe the picture (optional)")
      await waitFor(() => {
        expect(statuses(dialog)).toContain("Picture added.")
      })
      await user.type(description, "The header")
      await user.click(within(dialog).getByRole("button", { name: "Post" }))

      await waitFor(() => {
        expect(adapter.all()).toHaveLength(1)
      })
      const comment = adapter.all()[0]?.comments[0]
      expect(comment).toMatchObject({ body: "", images: [{ type: "image/png", width: 40, height: 30, alt: "The header" }] })

      const thread = await screen.findByRole("dialog", { name: "Comment by Ana" })
      const link = await within(thread).findByRole("link", { name: "The header (opens in a new tab)" })
      expect(link).toHaveAttribute("target", "_blank")
      expect(within(link).getByRole("img")).toHaveAttribute("width", "40")
      // The list and the pin say "Picture" when the comment has no text.
      expect(screen.getByRole("button", { name: /^Comment by Ana: Picture/ })).toBeInTheDocument()
    })

    it("names a picture without a description after its author, and frees its URL when it goes", async () => {
      const { adapter, user } = setup()
      const ref = await adapter.uploadImage(pngFile())
      await act(async () => {
        await adapter.createThread({
          pageKey: "/demo",
          pageUrl: "",
          anchor: { selectors: ["#title"], stable: true, x: 0.5, y: 0.5, pageX: 10, pageY: 10, viewportWidth: 1024 },
          body: "See",
          author: { id: "guest_x", name: "Ben" },
          images: [{ id: ref.id }],
        })
      })
      await user.click(screen.getByRole("button", { name: /^Comment by Ben/ }))
      const thread = await screen.findByRole("dialog", { name: "Comment by Ben" })
      expect(await within(thread).findByRole("link", { name: "Picture from Ben (opens in a new tab)" })).toBeInTheDocument()
      const before = revoked
      await user.click(within(thread).getByRole("button", { name: "Close" }))
      await waitFor(() => {
        expect(revoked).toBeGreaterThan(before)
      })
    })

    it("pastes a picture, refuses other files, and removes a picture", async () => {
      const { user } = setup()
      const dialog = await openComposer(user)
      const box = within(dialog).getByLabelText("Comment")
      fireEvent.paste(box, { clipboardData: { files: [new File(["GIF89a"], "a.gif", { type: "image/gif" })], items: [] } })
      expect(await within(dialog).findByRole("alert")).toHaveTextContent("Pictures must be PNG, JPEG or WebP.")

      fireEvent.paste(box, { clipboardData: { files: [pngFile()], items: [] } })
      const remove = await within(dialog).findByRole("button", { name: "Remove picture" })
      await user.click(remove)
      // Focus lands on "Add picture", which takes over from the Remove button.
      await waitFor(() => {
        expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Add picture" }))
      })
      expect(within(dialog).queryByRole("button", { name: "Remove picture" })).toBeNull()
      expect(statuses(dialog)).toContain("Picture removed.")
    })

    it("keeps Post disabled while a picture uploads", async () => {
      const adapter = createMemoryAdapter()
      let finish: () => void = () => undefined
      const upload = adapter.uploadImage.bind(adapter)
      adapter.uploadImage = (file) =>
        new Promise((resolve, reject) => {
          finish = () => {
            upload(file).then(resolve, reject)
          }
        })
      const user = userEvent.setup()
      render(
        <>
          <h1 id="title">Order summary</h1>
          <ReviewComments adapter={adapter} pageKey="/demo" />
        </>
      )
      const dialog = await openComposer(user)
      await user.upload(within(dialog).getByLabelText("Choose pictures"), pngFile())
      expect(await within(dialog).findByText("Uploading…")).toBeInTheDocument()
      expect(within(dialog).getByRole("button", { name: "Post" })).toBeDisabled()
      // Says why, visibly, and again when Ctrl+Enter is pressed.
      expect(within(dialog).getByText("Wait for the picture to finish uploading.")).toHaveAttribute("role", "status")
      await user.type(within(dialog).getByLabelText("Comment"), "x{Control>}{Enter}{/Control}")
      expect(within(dialog).getAllByText("Wait for the picture to finish uploading.")).toHaveLength(2)
      expect(adapter.all()).toHaveLength(0)
      act(() => {
        finish()
      })
      await waitFor(() => {
        expect(within(dialog).getByRole("button", { name: "Post" })).toBeEnabled()
      })
      expect(statuses(dialog)).toContain("Picture added.")
    })
  })
})
