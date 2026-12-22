# Match the project's style

The comment tool should look like it belongs on the page. Change only the tool's own look, never the project's design.

## Which way?

- **No design system, or you can't tell:** `data-theme="auto"` on the script tag. The tool reads the page (background, text, font, main button, corners), follows light and dark, and corrects colours that would be hard to read. Nothing else to do.
- **A design system or named tokens:** keep `data-theme="auto"` and map the tokens too (below). Auto guesses from what's on screen. Tokens say what was meant, and still hold on a page with no main button.
- **They want the tool to stand apart from the design:** `data-theme="neutral"` (quiet, blue) or no `data-theme` (bold, black and magenta). Useful when reviewers mix up the tool with the prototype.

## Map a design system's tokens

1. Find the tokens the project really uses: CSS variables in the global stylesheet, a Tailwind `@theme` block or config, a theme file, or a tokens package. For shadcn/ui, look in `globals.css`.
2. Put one rule in the project's global CSS, after the tokens. It must be a normal stylesheet for the whole page, not a CSS module or scoped style.

```css
/* Open Website Feedback: use our own tokens */
[data-rc-host] {
  --rc-font: var(--font-sans);
  --rc-bg: var(--popover);
  --rc-fg: var(--popover-foreground);
  --rc-fg-muted: var(--muted-foreground);
  --rc-accent: var(--primary);
  --rc-accent-fg: var(--primary-foreground);
  --rc-focus: var(--ring);
  --rc-radius: var(--radius);
}
```

The names on the right are shadcn/ui's. Use the project's own, and leave out any line it has no token for: auto fills it in. Point at the variables rather than copying values, so later changes and dark mode carry over.

- **Values must be complete.** Older shadcn/ui projects store colours as bare numbers (`--primary: 222 47% 11%`). Wrap them: `hsl(var(--primary))`.
- **Tokens must reach the end of `<body>`,** where the tool sits. If they're defined on a wrapper such as `.app`, or dark mode is a class on a wrapper, `[data-rc-host]` can't see them. Then use auto alone, or define the same tokens on `:root`.
- **No CSS variables** (Sass, CSS-in-JS, a visual builder): write the values in, and say they won't follow later changes.
- **The React component** uses `theme="auto"` and `.rc-root` instead of `[data-rc-host]`.

| Variable | What it changes |
| --- | --- |
| `--rc-font`, `--rc-font-size` | Text |
| `--rc-bg`, `--rc-bg-subtle` | Panels; hover |
| `--rc-fg`, `--rc-fg-muted` | Text; times and hints |
| `--rc-border`, `--rc-border-strong`, `--rc-edge` | Lines; field outlines; panel outlines |
| `--rc-accent`, `--rc-accent-fg` | Main button and its text. Hover follows by itself with auto |
| `--rc-link`, `--rc-focus`, `--rc-danger` | Links; focus ring; errors |
| `--rc-radius`, `--rc-shadow` | Corners; panel shadow |
| `--rc-pin-1` to `--rc-pin-8`, `--rc-pin-radius` | One colour per person; pin shape (`0` square, `50%` round) |

Leave the eight pin colours alone unless asked. They tell people apart, and each one is readable with white initials.

## Check it

Look at the page with a comment open, and in dark mode if there is one. Auto corrects only the colours it picks itself, so check mapped ones: text and button labels need 4.5:1 against what's behind them, field outlines and the focus ring 3:1. If a token fails, leave that line out and tell the user.

If auto picks the wrong button colour, for example because a page has only coloured tags or a warning button, map `--rc-accent` and `--rc-accent-fg`. That's enough.
