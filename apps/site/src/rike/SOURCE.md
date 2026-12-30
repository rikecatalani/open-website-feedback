# Where these files come from

Copied from Rike Design System (a private repository) at commit `84a7305da321665ab061ebd79f3e6b55a99a9c70` on 2026-12-22. The system is copied as source, the way shadcn/ui works: this project owns its copy.

Only what this site uses was copied. The other themes, the other drawings, the TV layer and the sounds were left out on purpose, because this repository is public. Don't add them.

These files are not under the MIT licence: see [LICENSE.md](../../LICENSE.md).

| Here | From | Changed |
| --- | --- | --- |
| `styles/tokens.css` | `packages/tokens/src/index.css` | Name only |
| `styles/foundations.css`, `styles/surfaces.css` | `packages/tokens/src/` | No |
| `styles/themes.css` | `packages/tokens/src/themes.css` | Only the `rike` theme |
| `styles/globals.css` | `packages/ui/src/styles/globals.css` | Tokens import, `@source` path, and only the comment story's animations were kept |
| `styles/shadcn.css`, `styles/utilities.css` | `packages/ui/src/styles/` | No |
| `components/button.tsx`, `components/text-link.tsx`, `components/steps.tsx`, `components/divider.tsx` | `packages/ui/src/components/` | No |
| `components/surface.tsx` | `packages/ui/src/components/surface.tsx` | Theme type is `rike` only |
| `components/code-block.tsx` | `packages/ui/src/components/code-block.tsx` | Imports, English labels, and the code can be reached and scrolled by keyboard |
| `icons.tsx` | `packages/ui/src/icons/index.tsx` | Only the six icons used here |
| `illustrations.tsx` | `packages/ui/src/illustrations/index.tsx` | Only `CommentScene` |
| `comment-story.tsx` | `packages/ui/src/illustrations/comment-story.tsx` | Imports |

The font is Outfit, from the copy bundled with `packages/react` (OFL, `LICENSES/OFL-1.1-Outfit.txt`).
