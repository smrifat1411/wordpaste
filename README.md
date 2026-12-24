# wordpaste

[![npm version](https://img.shields.io/npm/v/wordpaste.svg)](https://www.npmjs.com/package/wordpaste)
[![CI](https://github.com/smrifat1411/wordpaste/actions/workflows/ci.yml/badge.svg)](https://github.com/smrifat1411/wordpaste/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/npm/l/wordpaste.svg)](./LICENSE)

**Paste from anywhere. It comes out right.**

Every app puts its own kind of HTML on the clipboard. Paste it into a web editor
and lists turn into typed numbers, tables lose their formatting, and fonts,
colours, comments and deleted text come along.

wordpaste is one function that fixes that HTML before your editor sees it. The
structure and formatting your users wrote stay. What the other app added goes.

It handles Word, Excel, Google Docs, Google Sheets, LibreOffice, Outlook,
ChatGPT, Claude, Gemini, DeepSeek and [more](#where-it-works), in Tiptap,
ProseMirror, Lexical, Quill, TinyMCE, CKEditor or a plain `contenteditable`.

**[Try it](https://smrifat1411.github.io/wordpaste/)** with samples from Word,
Excel, Google Docs, ChatGPT, Claude and Gemini, or paste your own.
**[Read the guide](https://smrifat1411.github.io/wordpaste/guide.html)** for the
exact code for your editor.

![Six things before and after wordpaste: lists, tables, fonts and colours, tracked changes, code from AI chats, and equations.](https://smrifat1411.github.io/wordpaste/og.png)

## What it fixes

| Your users paste | Without it | With it |
| --- | --- | --- |
| A list from Word | Paragraphs with the numbers typed in | A real list, nested, with the same numbering |
| A table from Excel | Bold and alignment are lost | Bold, alignment and merged cells stay |
| Styled text | The other app's colours, fonts and sizes | Bold, italic and links, in your own style |
| Code from an AI chat | A language label and "Copy" in the text | Only the code |
| A reviewed document | Deleted text and comments come along | Only the final text |
| An equation | A picture or loose characters | LaTeX they can edit |

I first wrote it for an exam system where teachers paste question papers out of
Word. The editors I looked at either charge for Word paste or lose the
equations. That system led to [Lectave](https://lectave.com), the learning
management system I build now.

## Install

```bash
npm install wordpaste
# or: pnpm add wordpaste / yarn add wordpaste / bun add wordpaste
```

6.3 kB gzipped, no dependencies, TypeScript types included.

Without a build step, import it from a CDN. Pin the version, because browsers
cache the unpinned URL and keep serving an old release.

```html
<script type="module">
  import { transformPastedHTML } from 'https://esm.sh/wordpaste@0.14.1';
</script>
```

## Use

`transformPastedHTML` takes the clipboard HTML and returns clean HTML. It works
out which app the paste came from.

### Tiptap and ProseMirror

```js
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { transformPastedHTML } from 'wordpaste';

new Editor({
  element,
  extensions: [StarterKit],
  editorProps: { transformPastedHTML },
});
```

In ProseMirror it is the same prop, passed directly:

```js
new EditorView(element, { state, transformPastedHTML });
```

Run it: [Tiptap](https://smrifat1411.github.io/wordpaste/examples/tiptap.html),
[ProseMirror](https://smrifat1411.github.io/wordpaste/examples/prosemirror.html)

### React, Vue and Next.js

The `editorProps` line does not change.

<details>
<summary>React component</summary>

```jsx
// React — @tiptap/react
'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { transformPastedHTML } from 'wordpaste';

export function WordEditor() {
  const editor = useEditor({
    extensions: [StarterKit],
    editorProps: { transformPastedHTML },
  });

  return <EditorContent editor={editor} />;
}
```

</details>

<details>
<summary>Vue component</summary>

```vue
<!-- Vue 3 — @tiptap/vue-3 -->
<script setup>
import { useEditor, EditorContent } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import { transformPastedHTML } from 'wordpaste';

const editor = useEditor({
  extensions: [StarterKit],
  editorProps: { transformPastedHTML },
});
</script>

<template>
  <EditorContent :editor="editor" />
</template>
```

</details>

In Next.js the component needs `'use client'`. Importing wordpaste on the server
is fine; calling it there throws, because there is no `DOMParser`.

Run it: [React](https://smrifat1411.github.io/wordpaste/examples/react.html),
[Vue](https://smrifat1411.github.io/wordpaste/examples/vue.html)

### Lexical

Lexical has no paste prop, so handle the paste command.

<details>
<summary>Lexical code</summary>

```js
import { PASTE_COMMAND, COMMAND_PRIORITY_HIGH, $getRoot, $insertNodes } from 'lexical';
import { $generateNodesFromDOM } from '@lexical/html';
import { transformPastedHTML } from 'wordpaste';

editor.registerCommand(
  PASTE_COMMAND,
  (event) => {
    const html = event.clipboardData?.getData('text/html');
    if (!html) return false;

    event.preventDefault();
    const dom = new DOMParser().parseFromString(transformPastedHTML(html), 'text/html');

    editor.update(() => {
      $getRoot().selectEnd();
      $insertNodes($generateNodesFromDOM(editor, dom));
    });
    return true;
  },
  COMMAND_PRIORITY_HIGH,
);
```

</details>

Run it: [Lexical](https://smrifat1411.github.io/wordpaste/examples/lexical.html)

### Quill

Quill 2 has no paste prop either, so extend its clipboard module. The matcher
hands equations to Quill's own `formula` format, which needs KaTeX on the page
as `window.katex`. Quill has no display mode, so block equations become inline.

<details>
<summary>Quill code</summary>

```js
import Quill from 'quill';
import { transformPastedHTML } from 'wordpaste';

const Clipboard = Quill.import('modules/clipboard');
const Delta = Quill.import('delta');

class WordClipboard extends Clipboard {
  onPaste(range, { html, text }) {
    super.onPaste(range, { html: html && transformPastedHTML(html), text });
  }
}
Quill.register('modules/clipboard', WordClipboard, true);

new Quill('#editor', {
  theme: 'snow',
  modules: {
    clipboard: {
      matchers: [['span[data-latex]', (node) => new Delta().insert({ formula: node.dataset.latex })]],
    },
  },
});
```

</details>

Run it: [Quill](https://smrifat1411.github.io/wordpaste/examples/quill.html)

### No editor library

```js
import { transformPastedHTML } from 'wordpaste';

element.addEventListener('paste', (event) => {
  const html = event.clipboardData.getData('text/html');
  if (!html) return;

  event.preventDefault();
  document.execCommand('insertHTML', false, transformPastedHTML(html));
});
```

This puts HTML straight into the page, so read [Security](#security) first.

Run it: [vanilla JavaScript](https://smrifat1411.github.io/wordpaste/examples/vanilla.html)

### Other editors

The [guide](https://smrifat1411.github.io/wordpaste/guide.html#editors) has the
exact code for TinyMCE, CKEditor 5, Froala, Plate, BlockNote, Milkdown and Trix.
[docs/other-editors.md](./docs/other-editors.md) adds Svelte, Angular and
Markdown.

## Showing equations

If you see raw text like `\frac{a}{b}` on the page, the conversion worked and
nothing is drawing the result yet. wordpaste gives you the LaTeX; your editor or
a maths library renders it.

In Tiptap, install
[`@tiptap/extension-mathematics`](https://tiptap.dev/docs/editor/extensions/nodes/mathematics).
It reads this markup as it is. Anywhere else, use [KaTeX](https://katex.org):

```js
document.querySelectorAll('[data-latex]').forEach((el) => {
  katex.render(el.dataset.latex, el, { throwOnError: false });
});
```

Every equation comes out inline, also one that stood on its own line.

## Where it works

| Copied from | Cleaned up | Equations | Real copy tested |
| --- | --- | --- | --- |
| Microsoft Word | Yes | Yes | Word 2007 (Windows), Word 15 (Mac) |
| Excel | Yes | Not checked | Excel 16 (Mac) |
| Google Sheets | Yes | None in this app | Chrome |
| Google Docs | Yes | No | Not yet |
| LibreOffice Writer | Yes | Yes | Not yet |
| Outlook | Yes | Not checked | Not yet |
| ChatGPT, Claude | Equations and code blocks | Yes | Chrome |
| Gemini | Equations and code blocks | Yes | Chrome, code blocks only |
| DeepSeek, Grok | Equations and code blocks | Yes | Not yet |
| Doubao, Qwen | Equations | Yes | Not yet |
| Kimi | Code blocks | No | Not yet |

"Not yet" means the tests use HTML I wrote by hand or took from the page's code.
If you use one of those apps, the raw clipboard HTML in an issue would help a lot.
Anything not listed keeps its HTML and only loses its text colours.

**Kept:** bold, italic, underline, superscript, subscript, links, lists, tables,
merged cells, text alignment.

**Removed:** colours, highlights, fonts, font sizes, hidden text, review
comments, tracked deletions.

A few things worth knowing:

- **Lists.** Word pastes each item as a paragraph with the number typed in.
  wordpaste turns them back into nested `<ol>` and `<ul>`, with the numbering
  style and start value.
- **AI chats.** They draw equations out of loose characters, and that is what a
  plain paste gives you. wordpaste finds the LaTeX or MathML behind them and
  leaves one editable equation. It also drops the language label and Copy button
  from code blocks. Other sites that use KaTeX with MathML work the same way.
  Kimi copies only the characters, so its equations cannot be recovered.
- **Alignment.** It is kept as `style="text-align:…"`, but your editor has to
  accept that. In Tiptap, add
  [`@tiptap/extension-text-align`](https://tiptap.dev/docs/editor/extensions/functionality/textalign).
- **Tables.** They come through as plain `<table>` markup, and your editor needs a
  table extension to keep them. In Tiptap, that is
  [`@tiptap/extension-table`](https://tiptap.dev/docs/editor/extensions/nodes/table).
- **Images.** Word points at files on the writer's own disk, which a web page
  cannot open, so those are dropped. `https:`, `data:` and `blob:` images stay.
  The image files arrive separately in `clipboardData.files` for your app to
  upload.
- **Google Docs equations.** Docs copies them as images, so there is no LaTeX to
  recover.

## In Tiptap and Lexical

wordpaste is an independent project. This is where the editors' own projects have
picked it up:

- **Tiptap** lists it in
  [Awesome Tiptap](https://github.com/ueberdosis/awesome-tiptap#community-extensions),
  the list of community extensions the Tiptap team keeps.
- **Lexical** ships its own import for Word lists since 0.50. I wrote it, in
  [#9082](https://github.com/facebook/lexical/pull/9082).
- **Lexical** 0.53 added a way to clean HTML during a paste, and
  [#9312](https://github.com/facebook/lexical/pull/9312) names wordpaste as an
  example of what it is for.

## Content you already saved

If Word HTML is already in your database, run the same function over it. The
[guide](https://smrifat1411.github.io/wordpaste/guide.html#stored) has a script
for Node and says what to check first.

## Equations from a .docx file

`ommlToLatex` is the equation converter on its own. Use it when you read `.docx`
files yourself and want the maths, which tools like
[mammoth](https://github.com/mwilliamson/mammoth.js) leave out. Unzip the file,
take each `<m:oMath>` from `word/document.xml`, and pass it in:

```js
import { ommlToLatex } from 'wordpaste';

ommlToLatex(
  '<m:oMath><m:f><m:num><m:r>a</m:r></m:num><m:den><m:r>b</m:r></m:den></m:f></m:oMath>',
);
// '\\frac{a}{b}'
```

It returns an empty string if it cannot parse the input. The
[OMML to LaTeX page](https://smrifat1411.github.io/wordpaste/omml-to-latex.html)
lists every construct it supports and has a live converter.

Node has no `DOMParser`, so set one up before calling either function:

```js
import { JSDOM } from 'jsdom';
globalThis.DOMParser = new JSDOM().window.DOMParser;
```

## Security

wordpaste does not sanitise. `<script>` tags, `onclick` handlers and
`javascript:` links pass straight through.

Tiptap, ProseMirror and Lexical drop those themselves. If you insert the output
with `innerHTML` or `insertHTML`, run it through
[DOMPurify](https://github.com/cure53/DOMPurify) first:

```js
element.innerHTML = DOMPurify.sanitize(transformPastedHTML(html), {
  ADD_ATTR: ['data-latex', 'data-type'],
});
```

More in [SECURITY.md](./SECURITY.md).

## API

| Function | Returns |
| --- | --- |
| `transformPastedHTML(html)` | Clean HTML |
| `ommlToLatex(omml)` | LaTeX for one Word equation, or `''` |
| `hasWordMath(html)` | `true` if the paste contains equations it can convert |

Don't use `hasWordMath` to skip pasted images. Word sends a picture of each
equation alongside the real figures, with nothing to tell them apart, so you
would lose the author's diagrams too.

## Contributing

Found a paste that comes out wrong? Open an
[issue](https://github.com/smrifat1411/wordpaste/issues) with the raw clipboard
HTML. For a pull request, run `npm test` first. I keep the package small, so ask
before building a new feature.

Changes are in the [changelog](./CHANGELOG.md). [MIT licensed](./LICENSE).
