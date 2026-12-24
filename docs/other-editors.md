# wordpaste in other editors

Tiptap, ProseMirror, Lexical, Quill and plain `contenteditable` are covered in
the [README](https://github.com/smrifat1411/wordpaste#readme). This page lists
where the call goes in everything else, and what each editor does with the
equation `<span>` afterwards.

| Editor | Where to call `transformPastedHTML` | The equation span |
| --- | --- | --- |
| TinyMCE | `paste_preprocess: (editor, args) => { args.content = transformPastedHTML(args.content); }` | kept, shown as its LaTeX text |
| Froala | `events: { 'paste.beforeCleanup': (html) => transformPastedHTML(html) }` and `wordPasteModal: false` | kept, shown as its LaTeX text |
| CKEditor 5 | `editor.editing.view.document.on('clipboardInput', (evt, data) => { if (typeof data.content === 'string') data.content = transformPastedHTML(data.content); });` and leave out `PasteFromOffice`, which would clean it again | dropped unless General HTML Support allows `span[data-type][data-latex]`; a math plugin then renders it |
| Plate | a plugin with `inject: { plugins: { [HtmlPlugin.key]: { parser: { transformData: ({ data }) => transformPastedHTML(data) } } } }`, the shape of Plate's own `DocxPlugin`, which you then leave out | needs one deserializer rule per math plugin |
| BlockNote | `pasteHandler: ({ event, editor }) => { const html = event.clipboardData?.getData('text/html'); if (!html) return false; editor.pasteHTML(transformPastedHTML(html)); return true; }` | dropped; BlockNote has no math node |
| Milkdown | `ctx.update(editorViewOptionsCtx, (prev) => ({ ...prev, transformPastedHTML }))`, with `@milkdown/plugin-clipboard` 7.19.2 or later | rename to Milkdown's `data-type="math_inline"` in a parse rule |
| Trix | `addEventListener('trix-before-paste', (e) => { if (e.paste.html) e.paste.html = transformPastedHTML(e.paste.html); })` | dropped |
| Svelte, Angular | you construct `new Editor({ editorProps: { transformPastedHTML } })` yourself, so the Tiptap line is unchanged | rendered by `@tiptap/extension-mathematics` |
| Markdown | clean, then Turndown with a rule that turns `[data-latex]` into `$…$` | needs that rule |
