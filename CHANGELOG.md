# Changelog

All notable changes to this project are documented here. This project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html); while the major
version is `0`, minor versions may change behaviour.

## 0.15.1

### Fixed

- **An equation no longer changes how the rest of the page is cleaned.** One
  equation in a ChatGPT or Claude answer sent the whole paste through the Word
  cleaner, which removed struck-through text and some bold.
- **Word equations no longer vanish** when Word writes HTML such as
  `<span lang=EN-US>` or `&thinsp;` inside them.
- Units such as "25 °C" and "5 μm" in an equation give LaTeX that KaTeX accepts,
  and the letter Σ is no longer read as a sum.
- A bold item in a Google Docs list no longer makes the items under it bold.
- Links in Google Docs tables keep their bold and alignment.
- Numbered headings in Word stay headings.
- Nested Word lists that mix bullets and letters keep their own markers.
- Code keeps its indentation when it relies on `white-space: pre`, and words next
  to a code block are kept.

### Changed

- The source has one module per app, one place for equations and one set of DOM
  helpers. The three exported functions are the same.

## 0.15.0

### Changed

- **Fonts, sizes and margins now go from every paste.** Word and Google Docs
  already lost them, but text from other pages and AI chats lost only its
  colours. Alignment, bold, italic, underline, list style, width and height stay.
  HTML copied inside a ProseMirror editor still loses only its colours.

### Fixed

The first two came from testing on real copies for the first time.

- **Nested lists from Google Docs came out flat.** Docs writes a nested list as
  a separate list and keeps the depth in `aria-level`. Items now go back inside
  the item they belong to, and "a, b" and "i, ii" numbering is kept.
- **LibreOffice pastes were hardly cleaned.** Fonts, colours, margins and dead
  picture links stayed, and `align` was not turned into `text-align`, so editors
  dropped the alignment.
- Italic text from Gemini comes through as italic. Its page adds
  `font-style: normal`, which is now dropped.
- Links from Google Docs no longer carry an extra underline.

### Corrected

- Earlier versions said equations from LibreOffice Writer were converted. On a
  real copy, Writer leaves them out of the clipboard, so there is nothing to
  convert.

This adds 0.6 kB gzipped, for about 7 kB in total.

## 0.14.1

### Fixed

- **Equations from the current ChatGPT were still broken in 0.14.0.** ChatGPT no
  longer sends MathML; it keeps the LaTeX in `data-math-source`, which is read
  now. On a real copy with 26 equations, 0.14.0 recovered none and this release
  recovers all of them.
- **Code blocks from Claude, Gemini and DeepSeek** left their language label, and
  sometimes "Copy", as a line of text above the code.

### Added

- Equations from Doubao and Qwen.
- This adds 0.3 kB gzipped, for 6.3 kB in total.

### Known gaps

- Kimi puts only the drawn characters on the clipboard, so its equations cannot
  be recovered. Its code blocks are cleaned.
- DeepSeek, Grok, Doubao, Qwen and Kimi are tested on page markup, not on a real
  copy.

## 0.14.0

### Added

- **Equations pasted from ChatGPT stay editable.** ChatGPT, like most pages with
  maths, draws each equation twice with KaTeX, and the paste used to come out as
  doubled LaTeX followed by loose characters. It is one math node now. Gemini's
  `data-math` equations are read too.
- **Code blocks from AI chats lose their toolbar.** The language label and Copy
  button sit inside the `<pre>`, which made editors split the block apart.

### Fixed

- **MathML equations were often wrong.** This affects LibreOffice as well. Sums
  and products lost their limits (`\sum_{i=1}^{n}` came out as `∑i=1n`), and
  accents, matrices with brackets, `cases`, binomials, `\mathbb`, function names
  and spaces inside `\text` were lost or invalid. Of 50 test formulas, 22 came
  back unchanged before and 49 do now.
- An equation containing `&nbsp;` in its MathML disappeared.

### Notes

- Output for Word, Excel, Google Sheets and Google Docs is unchanged.
- `transformPastedHTML` grows by about 1.6 kB gzipped, to 6 kB, nearly all of it
  the MathML converter.

## 0.13.0

### Added

- **Spreadsheet pastes keep their formatting.** Excel stores each cell's bold,
  italic, underline and alignment in a `.xlNN` class whose rule lives in a
  `<style>` block that `body.innerHTML` never sees. Until now the class was
  left behind as junk and the formatting was lost. The rules are read first
  and become `<strong>`, `<em>`, `<u>` and `text-align`.
- **Google Sheets is detected.** Its paste used to pass through untouched,
  carrying a `<style>` block, a `<google-sheets-html-origin>` wrapper,
  `data-sheets-*` attributes and two `<div>`s around every link into the
  editor. Formatting becomes real tags; `colspan`, `rowspan` and links stay.
- Real clipboard dumps from Excel 16 for Mac and Google Sheets in Chrome back
  the tests (`test/fixtures/`).

### Docs

- `transformPastedHTML` is 4,428 B minified and gzipped (4.4 kB; 4,259 B at
  0.12.1), so the spreadsheet work costs +169 B: roughly 90 B Excel, 50 B
  Sheets, the rest the shared style-to-tags helper. Measured with rolldown
  minify and `gzip -9 -n`.

### Known gaps

- Excel for Windows adds `x:num` / `x:str` attributes to cells; no fixture
  yet, so they are left alone. Excel Online and LibreOffice Calc are not
  captured yet either.

## 0.12.1

### Fixed

- **Every image pasted from Word for Windows was deleted.** Word wraps each
  `<img>` in `<![if !vml]>…<![endif]>` and the cleaner dropped that block
  whole, so even a web or data image never survived. The block is unwrapped
  now. `file:///` images are still dropped, as documented.
- **`blob:` images are kept.** Safari rewrites Word's local images to blob
  URLs the page can fetch; they were being removed with the dead `file:///`
  ones.

### Docs

- The size claim was stale. `transformPastedHTML` is 4.3 kB minified and
  gzipped (3.9 kB at 0.11.2; the README still said 3.6). The number is now
  the measured one, and `ommlToLatex` on its own is 1.7 kB.
- Real clipboard dumps from Word 15 for Mac and Word 2007 for Windows live in
  `test/fixtures/` (MIT sources, see the NOTICE there) and back the tests.

## 0.12.0

### Fixed

- **Lists inside table cells and Outlook messages stayed frozen as text.** The
  list rebuild only looked at direct children of `<body>`; Outlook wraps the
  message in `<div class=WordSection1>` and a list in a cell belongs to its
  `<td>`. Every block container is scanned now.
- **Lettered and roman lists lost their start.** `c.`, `d.` gives
  `<ol type="a" start="3">`; `iv.`, `v.` gives `start="4"`. Legal numbering
  (`1.1.`, `1.2.`) is ordered instead of turning into bullets.
- **Google Docs superscript and subscript were dropped**, although the README
  said they survive. `vertical-align: super` / `sub` become `<sup>` / `<sub>`
  before the styles go.
- **Footnote and endnote markers vanished.** Word keeps the `[1]` in a
  downlevel block the cleaner deleted. It stays, as `<sup>`, inside its link
  to the note.
- **An `<o:p>` or `&nbsp;` inside an equation made the whole equation
  disappear.** The OMML parser now knows the `o:` prefix and the entity.

### Changed

- **Hidden text, review comments and tracked deletions are removed.** Runs
  styled `display:none` or `mso-hide:all`, the comment list Word appends with
  its `[A1]` anchors, and `<del>` are dropped; `<ins>` is unwrapped.
- **Word leftovers are gone:** empty bookmarks (`<a name="_Toc…">`), bare
  `<span>` wrappers, the `SpellE` / `GramE` / `WordSection` classes, and the
  `background:` shorthand.

### Docs

- A Quill example (`examples/quill.html`) with its README section, and an
  "Other editors" table giving the paste hook for TinyMCE, Froala, CKEditor 5,
  Plate, BlockNote, Milkdown, Trix, Svelte, Angular and Markdown.
- The README no longer claims "one line to wire into any editor". Cleaning is
  one line; rendering the equations is native only in Tiptap.

## 0.11.2

Metadata only; no code changed.

- The npm description now names every source the cleaner handles (Microsoft
  Word, LibreOffice Writer, Google Docs, Outlook, Excel) instead of only
  Microsoft Word. That line is what npm search shows, and it undersold the
  package.

## 0.11.1

Documentation only; no code changed. Published so the npm page shows it.

- `ommlToLatex` moves out of "Advanced" into its own section, "Reading
  equations from a .docx", with the Node/jsdom setup beside it and a current
  list of what it handles.
- Limits no longer says "browser only" and "not a .docx reader" without
  saying where the real boundary is.
- `hasWordMath` is cut to the one warning that matters.
- Install is one block instead of four.

## 0.11.0

### Fixed

- **Every equation accent came out as `\hat`.** `<m:acc>` ignored
  `<m:accPr><m:chr>`, so a vector `a⃗` rendered as `â`, a time derivative
  `ẋ` as `x̂`, and so on. The accent character now selects the command —
  `\vec`, `\bar`, `\dot`, `\ddot`, `\tilde`, `\check`, `\breve`,
  `\acute`, `\grave`, `\overline`, `\overleftarrow` — with `\hat` kept as
  the fallback for an absent or unrecognised one. This is the fix most likely
  to change output you already have, and it fails silently in the old
  behaviour: the equation still renders, it is simply the wrong symbol.

- **Binomial coefficients rendered as fractions.** `<m:f>` ignored
  `<m:fPr><m:type>`. `noBar` — how Word writes `C(n, k)` — is now `\binom`,
  and `lin` / `skw` are written inline with a slash.

- **Some delimiters produced LaTeX that would not compile.** `<m:begChr>` and
  `<m:endChr>` were passed to `\left` and `\right` raw, so `‖ ⌊ ⌋ ⌈ ⌉ ⟨ ⟩`
  went through as literal characters. They are now mapped to `\|`,
  `\lfloor`, `\rceil`, `\langle` and the rest.

- **An empty delimiter became a stray parenthesis.** Word writes the open side
  empty for a cases block. That was indistinguishable from "absent" and fell
  back to `(`, leaving the expression unbalanced. An empty side is now
  `\left.` / `\right.`.

- **`<m:sepChr>` was ignored**, so delimiter arguments were always joined with
  a comma.

- **`<m:barPr><m:pos val="bot"/>` is an underline**, not an overline.

### Added

- `<m:sPre>` — pre-sub/superscript, as in an isotope `¹⁴₆C`. It previously
  fell through and emitted its parts in the wrong order.
- `<m:eqArr>` — Word's multi-line equation array, which previously ran
  together into a single line. Now `\begin{aligned}`.
- A standalone page for the converter:
  [OMML to LaTeX](https://smrifat1411.github.io/wordpaste/omml-to-latex.html),
  with a live converter and the full construct table.

### Changed

- Dev only: vitest 3 → 5, clearing GHSA-82fw-gwwq-j7x9. The published package
  has no runtime dependencies and was never affected. CI now runs unit tests on
  node 22 and 24 (vitest 5 requires >= 22.12) and smoke-tests the real tarball
  on 20, 22 and 24 — broader coverage of the published artifact than before.

## 0.10.1

### Fixed

- **The `hasWordMath` example lost pasted figures.** The documented `onPaste`
  handler bailed out of the entire paste whenever the content carried math, to
  dodge Word's rasterised copy of an equation. It discarded *every* picture to
  avoid one, so a question pasted out of Word arrived with its diagrams missing
  and nothing said so. Found in a real exam paper where the math-heavy questions
  had lost their figures.

  Nothing in the clipboard identifies which file is the equation screenshot:
  [`DataTransfer.files`](https://developer.mozilla.org/en-US/docs/Web/API/DataTransfer/files)
  documents no ordering and no relationship to the `text/html` flavour. So the
  README now says to upload every pasted file — an extra picture of an equation
  is visible and takes one click to remove, while a missing figure is invisible
  until someone sits the exam.

  Documentation only; no code changed. `hasWordMath` still does its real job,
  which is deciding whether to run the OMML conversion.

## 0.10.0

### Fixed

- **Word's line wrapping no longer becomes real line breaks.** Word pretty-prints
  the HTML it puts on the clipboard, so a sentence that merely *wraps* in the
  document window arrives with newlines inside a single text node. A browser
  collapses those when it renders, which is why this stayed invisible — until
  the editor is styled `white-space: pre-wrap`, which is Quill's default and
  common in Tiptap setups. There the author sees line breaks they never typed
  ([quill#1979](https://github.com/slab/quill/issues/1979)).

  Runs of whitespace in text nodes now collapse to a single space. `&nbsp;` is
  left alone — Word uses it for genuine spacing, and `\s` would have eaten it —
  and `<pre>`/`<textarea>` keep their whitespace, being the one place a source
  newline was meant to be a newline.

- **Server-side use needs only `DOMParser` again.** The documented Next.js setup
  supplies `globalThis.DOMParser` and nothing else, but the code also read
  `Node.TEXT_NODE`. Since `Node` is not a global there, every list or math paste
  threw `ReferenceError: Node is not defined` before any parsing began. The node
  type constants are now plain values.

## 0.9.0

### Changed

- **Lists become real lists.** Word does not paste a list as a list — every item
  is a `<p>` carrying `mso-list` styles, with the bullet or number sitting in the
  text as literal characters. Stripping the styling naively kept `1.` and `2.`
  frozen into the paragraph, so reordering or inserting an item left the
  numbering permanently wrong.

  wordpaste now reads those markers before discarding them and rebuilds
  `<ul>`/`<ol>`: ordered vs bulleted from the marker, the sequence read from the
  whole run so `i.` `ii.` is roman rather than alpha, nesting by `mso-list`
  level, and `start` preserved when a list does not begin at 1. `mso-list` also
  joined `isWordHtml`, which had been missing list-only fragments.

## 0.8.0

### Removed

- The public API is three functions instead of eleven. `isWordHtml`,
  `isGoogleDocsHtml`, `cleanWordHtml`, `cleanGoogleDocsHtml`,
  `stripInlineColors`, `mathNodeHtml`, `escapeLatexAttr` and `escapeLatexText`
  are now internal.

  Working out whether a paste came from Word or Google Docs was never the
  caller's job — `transformPastedHTML` does it. Exposing the routing made
  eleven decisions out of one, and every export is a promise to keep forever.

  `cleanWordHtml` went too: it took a `renderMath` option for custom equation
  markup, but being Word-only it silently skipped the Google Docs handling.
  If you need custom markup, open an issue and it comes back properly.

  Breaking, and deliberately done now — the package is days old and nothing
  depends on the old surface yet.

### Changed

- README leads with the one function. The two remaining extras are under
  Advanced, where a first-time reader will not trip over them.

## 0.7.0

### Added

- Google Docs now gets a real clean instead of only a colour fix.
  `isGoogleDocsHtml` and `cleanGoogleDocsHtml` are exported, and
  `transformPastedHTML` routes to them automatically.

  Docs wraps every paste in `<b style="font-weight:normal">`. Strip that style
  and the whole paste turns bold — the most common Docs paste bug there is. It
  is unwrapped before anything else touches it.

  Docs also carries bold and italic as inline styles rather than tags, so a
  blind style strip would have destroyed the formatting. Those become real
  `<strong>`, `<em>`, `<u>` and `<s>` first.

  A Docs paste now comes out around 64% smaller, against 12% before.

## 0.6.1

### Documentation

- The size badge on the npm page read "rate limited by upstream service" —
  bundlephobia has been unreliable. Switched to bundlejs, which reports the size.
- That badge says 2.5 kB while everything written said 2.4 kB. Both were true
  under different measurements, but they disagreed in public. Now 2.5 kB
  everywhere, matching what the badge shows.

## 0.6.0

### Fixed

- Units and words inside an equation now render upright instead of italic. Word
  marks these runs with `<m:nor/>` — `2.5 m`, `and`, `m/s` — and without it the
  metre in `y₁ = 2.5 m` came out as an italic variable. Those runs are now
  wrapped in `\text{}`.

  Found by running the converter over a real Word exam paper rather than
  hand-written samples: 8 of its 98 equations were affected.

## 0.5.1

### Documentation

- Added `SECURITY.md` and a Security section to the README. wordpaste removes
  Word's formatting junk, **not** dangerous markup — `<script>`, `<iframe>`,
  inline event handlers and `javascript:` URLs pass through. That is safe inside
  Tiptap, ProseMirror or Lexical, whose schemas drop them, but not if you insert
  the output with `innerHTML` yourself. Sanitise with DOMPurify in that case.

  No behaviour changed; this was always true and was simply undocumented.

## 0.5.0

### Added

- `transformPastedHTML(html)` — a ready-made paste handler that cleans Word and
  LibreOffice HTML and strips pasted colour from everything else. Named after
  ProseMirror's editor prop, so Tiptap and ProseMirror take it directly:
  `editorProps: { transformPastedHTML }`. Integration is now one line instead of
  a ten-line extension.
- Runnable single-file examples for React and Vue, alongside Tiptap,
  ProseMirror, Lexical and vanilla JavaScript.
- `npm run audit:docs`, run in CI: fails the build if a README anchor, relative
  link, example page or documented export does not match the code.

### Changed

- Documentation now separates **editors** (Tiptap, ProseMirror, Lexical,
  vanilla) from **frameworks** (React, Next.js, Vue). They are not alternatives
  to each other — wordpaste plugs into the editor, and the framework does not
  change the code.
- The playground's right-hand panel is a real Tiptap editor; equations can be
  clicked and edited.
- `examples/plain.html` is now `examples/vanilla.html`. The old path redirects.

### Note

The low-level exports (`cleanWordHtml`, `isWordHtml`, `hasWordMath`,
`stripInlineColors`) are unchanged. `transformPastedHTML` composes them; use
them directly when you need `renderMath` or a different guard.

## 0.4.0

### Changed

- `text-align` now survives a Word paste. Everything else in the `style`
  attribute is still removed. Alignment is layout the author chose, not Word
  decoration, and `stripInlineColors` already preserved it — the two disagreed.

  Word writes `text-align:justify` on justified paragraphs, so justified
  documents now arrive justified.

  Your editor must also understand the style: Tiptap drops it without
  [`@tiptap/extension-text-align`](https://tiptap.dev/docs/editor/extensions/functionality/textalign).

## 0.3.0

### Changed

- An equation now degrades to readable LaTeX instead of an empty element. The
  LaTeX is written as the element's text as well as into `data-latex`, so a
  project with no maths renderer sees `\frac{a}{b}` rather than a blank gap.
  Tiptap's maths nodes are atoms that read the attribute, so nothing changes
  when a renderer is installed.

### Fixed

- `escapeLatexAttr` did not escape `<` or `>`. LaTeX contains both (`x < y`,
  `\langle`). Both escapers now share `escapeLatexText`.

### Added

- `escapeLatexText` is exported.

## 0.2.0

### Fixed

- `hasWordMath` now matches bare `<math>`. LibreOffice pastes MathML with no
  `mso-` markers, so the documented guard
  `isWordHtml(html) ? cleanWordHtml(html) : html` silently skipped it and the
  MathML conversion never ran.

## 0.1.0

Initial release. `cleanWordHtml`, `isWordHtml`, `hasWordMath`,
`stripInlineColors`, `ommlToLatex`, `mathNodeHtml`.
