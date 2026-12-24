/**
 * Word → clean HTML paste transformer.
 *
 * Word copies produce HTML with:
 *   - OMML equations: <m:oMath>…</m:oMath> — Word's DEFAULT clipboard math format
 *     (per Microsoft's RichEdit HTML docs), the same OMML stored in a .docx.
 *   - MathML equations: inside <!--[if gte msEquation 12]><math>…</math><![endif]-->
 *     (older Word, or Word configured to copy MathML). LibreOffice pastes bare
 *     <math>.
 *   - Massive inline styles, mso-* class attributes, XML namespace declarations,
 *     and a rasterized image fallback in downlevel (<![if !msEquation]>) blocks.
 *
 * Strategy (string phase is case-sensitive — the text/html parser lowercases tag
 * names, which breaks the OMML walker — so equation conversion happens BEFORE the
 * DOM cleanup):
 *   1. Unwrap Word's msEquation conditional comments so their math is live.
 *   2. OMML (<m:oMath> / <m:oMathPara>) → math nodes via the `ommlToLatex` walker.
 *   3. Standalone MathML (<math>) → math nodes.
 *   4. Strip leftover conditional / downlevel comments (the image fallbacks).
 *   5. DOMParser cleanup: drop remaining namespaced elements, styles, mso-*
 *      classes, dead file:// images, empty paragraphs.
 */

import { mathmlToLatex } from './mathml-to-latex.js';
import { ommlToLatex, mathNodeHtml } from './omml-to-latex.js';

// Node.TEXT_NODE / Node.ELEMENT_NODE by value. The `Node` global only exists in
// a real DOM, and the documented server-side setup supplies `DOMParser` alone —
// reading `Node.TEXT_NODE` there threw ReferenceError before any parsing began.
const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

// Chat apps that leave the LaTeX in an attribute: ChatGPT, Gemini, Doubao.
const MATH_SOURCE =
  /\sdata-math-source=|class="(?:[^"<>]{0,200}\s)?math-(?:inline|block)\b[^<>]{0,300}\sdata-math=|\s(?:data-custom-)?copy-text="\s*(?:\\[([]|\$)/;

/** Emits the markup for one equation. `block` is true for display equations. */
export type RenderMath = (latex: string, block: boolean) => string;

export type CleanWordHtmlOptions = {
  /** Defaults to `mathNodeHtml`. Override to emit markup for another editor. */
  renderMath?: RenderMath;
};

export function isWordHtml(html: string): boolean {
  return (
    html.includes('xmlns:o="urn:schemas-microsoft-com') ||
    html.includes('xmlns:w="urn:schemas-microsoft-com') ||
    html.includes('xmlns:m="http://schemas.openxmlformats.org') ||
    html.includes('<!--[if') ||
    html.includes('mso-bidi') ||
    html.includes('mso-fareast') ||
    html.includes('mso-list')
  );
}

/**
 * True when the paste carries recoverable math — OMML, Word's msEquation
 * fallback, or bare MathML. Use it to decide whether the conversion is worth
 * running, and to catch LibreOffice, which has no `mso-` markers. Do not use
 * it to skip pasted images: the rasterized equation and the author's real
 * figures arrive in the same `clipboardData.files` list, indistinguishable.
 */
export function hasWordMath(html: string): boolean {
  return /<m:oMath|\[if gte msEquation|<math[\s>]/i.test(html) || MATH_SOURCE.test(html);
}

// ── Rendered maths and code blocks ─────────────────────────────────────────

/**
 * Pages draw equations with KaTeX, whose glyphs are useless as text. Next to them
 * is the LaTeX in an attribute (ChatGPT, Gemini, Doubao), or MathML (Claude,
 * DeepSeek, Grok). Swap the whole thing for one math node. Kimi sends the glyphs
 * and nothing else, so there is no equation to recover there.
 */
const RENDERED_MATH =
  '[data-math-source], .math-block[data-math], .math-inline[data-math], ' +
  '[data-custom-copy-text], [copy-text], .katex-display, .katex';

function latexOf(el: Element): string {
  const source = el.getAttribute('data-math-source') ?? el.getAttribute('data-math');
  if (source) return source.trim();

  const copy = el.getAttribute('data-custom-copy-text') ?? el.getAttribute('copy-text') ?? '';
  const delimited = /^\s*(?:\\\(|\\\[|\${1,2})([\s\S]+?)(?:\\\)|\\\]|\${1,2})\s*$/.exec(copy);
  if (delimited) return delimited[1]!.trim();

  const math = el.querySelector('math');
  return math ? mathmlToLatex(math) : '';
}

function replaceRenderedMath(html: string, renderMath: RenderMath): string {
  if (!/\bkatex\b/.test(html) && !MATH_SOURCE.test(html)) return html;

  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll(RENDERED_MATH).forEach((el) => {
    if (!doc.contains(el)) return;
    const latex = latexOf(el);
    if (latex) el.outerHTML = renderMath(latex, false);
  });
  return doc.body.innerHTML;
}

const BUTTON = 'button, [role="button"]';

// Gemini, DeepSeek, Kimi, Claude.
const CODE_BOX =
  'code-block, .md-code-block, .segment-code, [role="group"][aria-label="Code"], [role="group"][aria-label$=" code"]';

/**
 * Chat apps put a language label and a Copy button around the code, or inside the
 * `<pre>` itself. Keep the code and drop the rest.
 */
function unwrapCodeBlocks(html: string): string {
  if (!/<pre[\s>]/i.test(html)) return html;

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const hasButtons = doc.querySelector(BUTTON) !== null;
  let changed = false;
  doc.querySelectorAll('pre').forEach((pre) => {
    const code = pre.querySelectorAll('code');
    if (code.length === 1 && code[0]!.parentElement !== pre) {
      pre.replaceChildren(code[0]!);
      changed = true;
    }

    const box = pre.closest(CODE_BOX) ?? (hasButtons ? toolbarBox(pre) : null);
    if (box && box.querySelectorAll('pre').length === 1) {
      box.replaceWith(pre);
      changed = true;
    }
  });
  return changed ? doc.body.innerHTML : html;
}

/** The nearest `<div>` that holds this code, a button, and at most a short label. */
function toolbarBox(pre: Element): Element | null {
  let box = pre.parentElement;
  // Toolbars sit close to the code; a longer climb only costs time on deep pages.
  for (let i = 0; i < 5 && box?.tagName === 'DIV' && !box.querySelector(BUTTON); i++)
    box = box.parentElement;
  if (box?.tagName !== 'DIV' || !box.querySelector(BUTTON) || box.querySelector('p, ul, ol, table, img, h1, h2, h3, h4, h5, h6'))
    return null;
  const around = (box.textContent ?? '').length - (pre.textContent ?? '').length;
  return around <= 40 ? box : null;
}

// ── LibreOffice ────────────────────────────────────────────────────────────

const LIBREOFFICE = /<meta name="generator" content="(?:LibreOffice|OpenOffice)/i;

/** LibreOffice writes fonts, colours and alignment as HTML 3 tags and attributes. */
function modernizeMarkup(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  doc.querySelectorAll('font').forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  doc.querySelectorAll('[bgcolor]').forEach((el) => el.removeAttribute('bgcolor'));
  doc.querySelectorAll('p[align], h1[align], h2[align], h3[align], h4[align], h5[align], h6[align], td[align], th[align]').forEach((el) => {
    el.setAttribute('style', `text-align: ${el.getAttribute('align')}`);
    el.removeAttribute('align');
  });
  return doc.body.innerHTML;
}

// ── Shared cleanup ─────────────────────────────────────────────────────────

/** Drop every inline style except text-align, which is the author's layout. */
function keepOnlyTextAlign(doc: Document): void {
  doc.querySelectorAll('[style]').forEach((el) => {
    const kept = (el.getAttribute('style') ?? '')
      .split(';')
      .filter((decl) => /^\s*text-align\s*:/i.test(decl))
      .join('; ')
      .trim();

    if (kept) el.setAttribute('style', kept);
    else el.removeAttribute('style');
  });
}

// ── Google Docs ────────────────────────────────────────────────────────────

export function isGoogleDocsHtml(html: string): boolean {
  return html.includes('docs-internal-guid') || html.includes('<google-sheets-html-origin');
}

// Docs carries bold and italic as inline styles, not tags. These have to become
// real elements before the styles are stripped, or the formatting is lost.
const STYLE_AS_TAG: Array<[RegExp, string]> = [
  [/font-weight\s*:\s*(bold(er)?|[6-9]00)/i, 'strong'],
  [/font-style\s*:\s*italic/i, 'em'],
  [/text-decoration[\w-]*\s*:[^;]*underline/i, 'u'],
  [/text-decoration[\w-]*\s*:[^;]*line-through/i, 's'],
  [/vertical-align\s*:\s*super/i, 'sup'],
  [/vertical-align\s*:\s*sub/i, 'sub'],
];

/** Wrap an element's content in the real tags its inline style implies. */
function applyInlineStyleAsTags(doc: Document, el: Element): void {
  const css = el.getAttribute('style') ?? '';
  for (const [pattern, tag] of STYLE_AS_TAG) {
    if (!pattern.test(css)) continue;
    // Docs underlines the text of every link; the link is the underline.
    if (tag === 'u' && el.closest('a')) continue;
    const wrapper = doc.createElement(tag);
    while (el.firstChild) wrapper.appendChild(el.firstChild);
    el.appendChild(wrapper);
  }
}

const LIST_TYPE: Record<string, string> = {
  'lower-alpha': 'a',
  'lower-latin': 'a',
  'upper-alpha': 'A',
  'upper-latin': 'A',
  'lower-roman': 'i',
  'upper-roman': 'I',
};

/**
 * Docs writes a nested list as separate sibling lists and keeps the depth only
 * in each item's `aria-level`. Put them back inside the item they belong to.
 */
function nestDocsLists(doc: Document): void {
  let open: Array<{ list: Element; level: number }> = [];

  doc.querySelectorAll('ol, ul').forEach((list) => {
    const first = list.querySelector(':scope > li[aria-level]');
    if (!first) return;

    const level = Number(first.getAttribute('aria-level'));
    const marker = /list-style-type\s*:\s*([\w-]+)/i.exec(first.getAttribute('style') ?? '');
    const type = LIST_TYPE[marker?.[1]?.toLowerCase() ?? ''];
    if (type && list.tagName === 'OL') list.setAttribute('type', type);

    if (list.previousElementSibling !== open[0]?.list) open = [];
    while (open.length && open[open.length - 1]!.level > level) open.pop();
    const last = open[open.length - 1];

    if (last && last.level < level) {
      last.list.lastElementChild!.append(list);
      open.push({ list, level });
    } else if (
      last &&
      last.list.tagName === list.tagName &&
      (list.tagName === 'UL' || list.hasAttribute('start'))
    ) {
      last.list.append(...Array.from(list.children));
      list.remove();
    } else {
      if (last && open.length > 1) last.list.after(list);
      open.pop();
      open.push({ list, level });
    }
  });

  doc.querySelectorAll('li[aria-level]').forEach((li) => {
    li.removeAttribute('aria-level');
    li.querySelectorAll(':scope > p[role="presentation"]').forEach((p) => p.removeAttribute('role'));
  });
}

/**
 * Clean a Google Docs or Google Sheets paste: unwrap Docs' fake bold wrapper
 * and Sheets' origin element, turn inline formatting into real tags, then
 * drop the font noise and Sheets' bookkeeping.
 */
export function cleanGoogleDocsHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  // Docs wraps the whole paste in <b style="font-weight:normal">. Unwrap it
  // FIRST — strip the style and a bare <b> makes everything bold.
  // Sheets wraps the table in <google-sheets-html-origin> and floats every
  // link inside two <div>s; both go the same way.
  doc
    .querySelectorAll(
      'b[id^="docs-internal-guid"], b[style*="font-weight:normal"], google-sheets-html-origin, td div',
    )
    .forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  // Sheets ships a <style> for cell borders inside the fragment. Editors drop
  // it; a plain contenteditable would insert it and border every table.
  doc.querySelectorAll('style').forEach((el) => el.remove());
  // Sheets underlines and colours a link cell as a whole; the link is the
  // underline. ponytail: drops the cell's text-align too, split the style if
  // a right-aligned link cell ever matters.
  doc.querySelectorAll('td a').forEach((link) => {
    link.removeAttribute('class');
    link.parentElement!.removeAttribute('style');
  });

  doc.querySelectorAll('br.Apple-interchange-newline').forEach((el) => el.remove());

  nestDocsLists(doc);
  doc.querySelectorAll('[style]').forEach((el) => applyInlineStyleAsTags(doc, el));

  keepOnlyTextAlign(doc);
  doc
    .querySelectorAll('[id^="docs-internal-guid"]')
    .forEach((el) => el.removeAttribute('id'));
  // Sheets' `data-sheets-*` bookkeeping, and the xmlns it puts on the table.
  doc.querySelectorAll('*').forEach((el) =>
    el.getAttributeNames().forEach((name) => {
      if (/^(?:xmlns|data-sheets)/.test(name)) el.removeAttribute(name);
    }),
  );

  return doc.body.innerHTML;
}

// ── Word lists ─────────────────────────────────────────────────────────────

/**
 * Word does not paste a list as a list. Every item arrives as a <p> carrying
 * `mso-list: l0 level1 lfo1` in its style, with the bullet or number sitting in
 * the text as a `mso-list:Ignore` span. Strip the styles and you keep "1." and
 * "2." frozen into the paragraph — reorder or insert an item and the numbering
 * is wrong forever, because nothing is numbering it any more.
 *
 * So the markers must be read before they are thrown away: they are the only
 * record of whether the list was ordered, which sequence it used, and where it
 * started. Word itself flags them `Ignore`, which is exactly the hint that they
 * are presentation, not content.
 */
const MSO_LIST = /mso-list\s*:\s*(l\d+)\s+level(\d+)/i;

type ListRunItem = { el: Element; level: number; marker: string };
type ListShape = { ordered: boolean; type?: string; start?: number };

/** The `mso-list:Ignore` span holding the literal bullet or number. */
function markerSpans(el: Element): Element[] {
  return Array.from(el.querySelectorAll('span[style*="mso-list"]')).filter((s) =>
    /ignore/i.test(s.getAttribute('style') ?? ''),
  );
}

function readListItem(el: Element): ListRunItem & { listId: string } | null {
  const found = MSO_LIST.exec(el.getAttribute('style') ?? '');
  if (!found) return null;
  return {
    el,
    listId: found[1]!.toLowerCase(),
    level: Number(found[2]),
    marker: markerSpans(el)[0]?.textContent ?? '',
  };
}

/** "1." / "a)" / "IV." → ordered. Word's bullets (·, o, §, ) carry no
 *  trailing punctuation — 'o' is a Courier bullet, not the letter. */
function parseMarker(marker: string): { ordered: boolean; body?: string } {
  const m = marker.replace(/[\s ]+/g, '');
  // Legal numbering ("1.1.", "2.3.1"): ordered, and the last segment is the
  // counter at this level — the levels above it are already in `mso-list`.
  const legal = /^(\d+\.)+(\d+)\.?$/.exec(m);
  if (legal) return { ordered: true, body: legal[2]! };
  if (!/^[([]?[0-9A-Za-z]+[.)\]]$/.test(m)) return { ordered: false };
  return { ordered: true, body: m.replace(/^[([]/, '').replace(/[.)\]]$/, '') };
}

/** "a" → 1, "c" → 3, "aa" → 27: Word continues past z with doubled letters. */
function alphaIndex(body: string): number {
  const b = body.toLowerCase();
  return (b.length - 1) * 26 + (b.charCodeAt(0) - 96);
}

function romanValue(body: string): number {
  const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  const b = body.toLowerCase();
  let total = 0;
  for (let k = 0; k < b.length; k++) {
    const cur = v[b[k]!]!;
    const next = v[b[k + 1]!] ?? 0;
    total += cur < next ? -cur : cur;
  }
  return total;
}

/**
 * Decide the shape from every marker at this level, not just the first — "i."
 * alone is ambiguous between roman and alpha, but "i., ii., iii." is not.
 */
function readListShape(markers: string[]): ListShape {
  const parsed = markers.map(parseMarker);
  if (!parsed.some((p) => p.ordered)) return { ordered: false };

  const bodies = parsed.filter((p) => p.ordered).map((p) => p.body!);
  const every = (re: RegExp) => bodies.every((b) => re.test(b));
  const multi = bodies.some((b) => b.length > 1);

  const from = (n: number) => (n > 1 ? n : undefined);
  if (every(/^\d+$/)) return { ordered: true, start: from(Number(bodies[0])) };
  if (every(/^[ivxlcdm]+$/) && multi)
    return { ordered: true, type: 'i', start: from(romanValue(bodies[0]!)) };
  if (every(/^[IVXLCDM]+$/) && multi)
    return { ordered: true, type: 'I', start: from(romanValue(bodies[0]!)) };
  if (every(/^[a-z]+$/))
    return { ordered: true, type: 'a', start: from(alphaIndex(bodies[0]!)) };
  if (every(/^[A-Z]+$/))
    return { ordered: true, type: 'A', start: from(alphaIndex(bodies[0]!)) };
  return { ordered: true };
}

function makeList(doc: Document, shape: ListShape): Element {
  const list = doc.createElement(shape.ordered ? 'ol' : 'ul');
  if (shape.type) list.setAttribute('type', shape.type);
  if (shape.start) list.setAttribute('start', String(shape.start));
  return list;
}

/** Word pads after the marker; once the marker span goes the padding is litter. */
function trimLeading(li: Element): void {
  while (
    li.firstChild &&
    li.firstChild.nodeType === TEXT_NODE &&
    !(li.firstChild.textContent ?? '').replace(/[\s ]+/g, '')
  ) {
    li.firstChild.remove();
  }
}

function buildList(doc: Document, run: ListRunItem[]): Element {
  const base = run[0]!.level;
  const shapeAt = (level: number) =>
    readListShape(run.filter((r) => r.level === level).map((r) => r.marker));

  const root = makeList(doc, shapeAt(base));
  // stack[n] is the list holding items at depth n.
  const stack: Element[] = [root];

  for (const { el, level } of run) {
    const depth = Math.max(0, level - base);

    // Deeper than anything open — nest new lists inside the current last item.
    while (stack.length <= depth) {
      const parent = stack[stack.length - 1]!;
      const host =
        parent.lastElementChild ?? parent.appendChild(doc.createElement('li'));
      const nested = makeList(doc, shapeAt(base + stack.length));
      host.appendChild(nested);
      stack.push(nested);
    }
    stack.length = depth + 1;

    markerSpans(el).forEach((s) => s.remove());

    const li = doc.createElement('li');
    while (el.firstChild) li.appendChild(el.firstChild);
    trimLeading(li);
    stack[depth]!.appendChild(li);
  }

  return root;
}

/**
 * Replace every run of consecutive Word list paragraphs with a real list.
 * Scans every block container, not just <body>: Outlook wraps the message in
 * <div class=WordSection1>, and a list inside a table cell is a child of the
 * <td>. Either way the items are never direct children of <body>.
 */
function rebuildWordLists(doc: Document): void {
  const containers = [
    doc.body,
    ...Array.from(doc.body.querySelectorAll('div, td, th, blockquote')),
  ];
  containers.forEach((c) => rebuildListsIn(doc, c));
}

function rebuildListsIn(doc: Document, container: Element): void {
  const blocks = Array.from(container.children);
  let i = 0;

  while (i < blocks.length) {
    const first = readListItem(blocks[i]!);
    if (!first) {
      i++;
      continue;
    }

    // A run ends at the first non-item, or when Word starts a different list.
    const run: ListRunItem[] = [];
    let j = i;
    for (; j < blocks.length; j++) {
      const item = readListItem(blocks[j]!);
      if (!item || item.listId !== first.listId) break;
      run.push(item);
    }

    const list = buildList(doc, run);
    run[0]!.el.replaceWith(list);
    run.slice(1).forEach((r) => r.el.remove());
    i = j;
  }
}

// ── Main cleaner ───────────────────────────────────────────────────────────

/**
 * Collapse runs of source whitespace inside text nodes.
 *
 * Word pretty-prints its clipboard HTML, so one sentence that merely *wraps* in
 * the document window arrives with real newlines inside a single text node. A
 * browser collapses those to a space when it renders, so this looks like a
 * no-op — until the editor is styled `white-space: pre-wrap`, which is Quill's
 * default and common in Tiptap setups. There the newlines become visible line
 * breaks the author never typed (slab/quill#1979).
 *
 * `pre` and `textarea` keep their whitespace: it is meaningful there, and that
 * is the one place a newline in the source was intended to be a newline.
 */
function collapseSourceWhitespace(node: Node): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === TEXT_NODE) {
      // Not \s — that also matches U+00A0, and Word leans on &nbsp; for real
      // spacing. Collapsing those would silently reflow indented text.
      (child as Text).data = (child as Text).data.replace(/[^\S\u00A0]+/g, ' ');
    } else if (
      child.nodeType === ELEMENT_NODE &&
      !/^(?:PRE|TEXTAREA)$/.test((child as Element).tagName)
    ) {
      collapseSourceWhitespace(child);
    }
  }
}

export function cleanWordHtml(
  html: string,
  { renderMath = mathNodeHtml }: CleanWordHtmlOptions = {},
): string {
  // 1. Unwrap Word's "msEquation" conditional comments so the OMML / MathML they
  //    guard for old browsers becomes live content we can convert.
  let processed = html.replace(
    /<!--\[if gte msEquation[^\]]*\]>([\s\S]*?)<!\[endif\]-->/gi,
    '$1',
  );

  // 2. OMML — Word's default clipboard math format. Convert on the raw string
  //    (case-sensitive: the text/html parser lowercases tag names, breaking the
  //    walker). oMathPara (display para) first so its inner oMath isn't converted
  //    twice. Reuses the same `ommlToLatex` walker as the .docx import. Everything
  //    lands INLINE so equations flow like text (compact), not as full-width
  //    centered bands — authors switch a specific equation to display via the
  //    editor's inline⇄display toggle.
  processed = processed
    .replace(/<m:oMathPara(?:\s[^>]*)?>[\s\S]*?<\/m:oMathPara>/g, (frag) =>
      renderMath(ommlToLatex(frag), false),
    )
    .replace(/<m:oMath(?:\s[^>]*)?>[\s\S]*?<\/m:oMath>/g, (frag) =>
      renderMath(ommlToLatex(frag), false),
    );

  // 3. Standalone MathML (LibreOffice, or Word configured to emit MathML) → inline.
  processed = replaceRenderedMath(processed, renderMath);
  processed = processed.replace(/<math[\s\S]*?<\/math>/gi, (mathml) => {
    const math = new DOMParser().parseFromString(mathml, 'text/html').querySelector('math');
    const latex = math ? mathmlToLatex(math) : '';
    return latex ? renderMath(latex, false) : '';
  });

  // 4. Strip leftover conditional / downlevel comments — including the rasterized
  //    image fallbacks Word pairs with each equation (<![if !msEquation]>…).
  processed = processed
    .replace(/<!--\[if[^\]]*\]>[\s\S]*?<!\[endif\]-->/gi, '')
    // Word guards list markers in a downlevel-REVEALED block, which is meant to
    // be shown. Unwrap it rather than dropping it: the marker is the only record
    // of how the list was numbered, and `rebuildWordLists` needs it below.
    .replace(/<!\[if\s*!supportLists\s*\]>([\s\S]*?)<!\[endif\]>/gi, '$1')
    // Footnote and endnote references live in the same kind of block. Keep
    // them, as superscripts, so "[1]" still points at the note below.
    .replace(
      /<!\[if\s*!support(?:Foot|End)notes\s*\]>([\s\S]*?)<!\[endif\]>/gi,
      '<sup>$1</sup>',
    )
    // Word on Windows puts every picture in one of these: the VML shape for
    // Word itself in a conditional comment, the plain <img> for everyone else
    // in this block. Dropping it dropped every image, whatever its src.
    .replace(/<!\[if\s*!vml\s*\]>([\s\S]*?)<!\[endif\]>/gi, '$1')
    .replace(/<!\[if[^\]]*\]>[\s\S]*?<!\[endif\]>/gi, '');

  // 5. DOMParser structural cleanup.
  const doc = new DOMParser().parseFromString(processed, 'text/html');

  // Things the author never meant the reader to see: hidden text, the review
  // comments Word appends as a list, and the "deleted" side of tracked changes.
  // These are read from styles, so they go before the styles do.
  doc.querySelectorAll('[style]').forEach((el) => {
    const style = el.getAttribute('style') ?? '';
    if (/display\s*:\s*none|mso-hide\s*:\s*all|mso-element\s*:\s*comment-list/i.test(style))
      el.remove();
  });
  doc.querySelectorAll('a[href^="#_msocom"], del').forEach((el) => el.remove());
  doc
    .querySelectorAll('ins')
    .forEach((el) => el.replaceWith(...Array.from(el.childNodes)));

  // Lists first — this reads the mso-list styles and marker spans that the
  // style and class stripping below is about to delete.
  rebuildWordLists(doc);

  // Remaining namespace-prefixed elements (o:p, w:*, v:*, stray m:*) → remove.
  Array.from(doc.querySelectorAll('*'))
    .filter((el) => el.tagName.includes(':'))
    .forEach((el) => el.remove());

  // Excel keeps each cell's bold, italic, underline and alignment in a `.xlNN`
  // rule inside <head><style>, which body.innerHTML never sees. Read the rules
  // off the raw string and turn them into tags before the classes go.
  for (const [, cls, rule] of html.matchAll(/\.(xl\d+)\s*\{([^}]*)\}/g))
    doc.querySelectorAll(`.${cls}`).forEach((cell) => {
      cell.setAttribute('style', rule!);
      applyInlineStyleAsTags(doc, cell);
    });

  keepOnlyTextAlign(doc);

  // Strip Word's own classes: mso-*, the spell/grammar markers, the section
  // wrapper. Anything else is the author's and stays.
  doc.querySelectorAll('[class]').forEach((el) => {
    if (/mso|spelle|grame|wordsection|^xl\d/i.test(el.getAttribute('class') ?? ''))
      el.removeAttribute('class');
  });

  // Bookmarks (<a name="_Toc…">, <a name="_Hlk…">, OLE_LINK) are empty
  // anchors with nothing to link to once the document is gone.
  doc.querySelectorAll('a[name]:not([href])').forEach((el) => {
    if (!el.textContent) el.remove();
  });

  // Word references pasted images by local path (file:///…) — dead links in a
  // browser. Drop them; genuine images arrive via the upload path instead.
  // `blob:` stays: Safari rewrites Word's local images to blob URLs the page
  // can fetch, and that is the only way a Mac paste keeps its pictures.
  doc.querySelectorAll('img').forEach((el) => {
    if (!/^(https?:|data:|blob:)/i.test(el.getAttribute('src') ?? '')) el.remove();
    else el.removeAttribute('v:shapes'); // pointed at the VML shape, now gone
  });

  // Clean up empty paragraphs left by o:p removal
  doc.querySelectorAll('p:empty').forEach((el) => el.remove());

  // Every Word run is a <span>; with its style and class gone most are bare
  // wrappers. Unwrap those so the output reads like HTML someone wrote.
  Array.from(doc.querySelectorAll('span'))
    .filter((el) => el.attributes.length === 0)
    .forEach((el) => el.replaceWith(...Array.from(el.childNodes)));

  collapseSourceWhitespace(doc.body);

  return doc.body.innerHTML;
}

/**
 * Drop inline text colour from pasted HTML, whatever produced it.
 *
 * `cleanWordHtml` only runs when `isWordHtml` matches, and Google Docs carries
 * no `mso-` markers — so Docs paste arrived untouched, bringing its default
 * `color: rgb(0,0,0)` with it. On a dark theme an inline colour beats the
 * stylesheet, so that pasted text renders black on a dark background and cannot
 * be read. 395 questions in the bank are in exactly that state.
 *
 * Pasted text adopting the document's own styling is what every editor does —
 * Notion, Confluence, Docs itself. This is the narrow version of that: ONLY
 * colour is removed, because the editor legitimately writes other inline styles
 * (text-align among them) and stripping the attribute wholesale would undo
 * them.
 */
export function stripInlineColors(html: string): string {
  if (!html.includes('style')) return html;

  const doc = new DOMParser().parseFromString(html, 'text/html');

  doc.querySelectorAll('[style]').forEach((el) => {
    const kept = (el.getAttribute('style') ?? '')
      .split(';')
      .filter(
        (decl) =>
          !/^\s*(?:background(?:-color)?|color)\s*:/i.test(decl) && decl.trim(),
      )
      .join('; ')
      .trim();

    if (kept) el.setAttribute('style', kept);
    else el.removeAttribute('style');
  });

  return doc.body.innerHTML;
}

/**
 * Clean a paste from Word or LibreOffice; drop colour from anything else so a
 * Google Docs paste can't put black text on a dark theme.
 *
 * Named after ProseMirror's editor prop so it can be passed by reference —
 * Tiptap takes the same prop via `editorProps`. No options for that reason.
 */
export function transformPastedHTML(html: string): string {
  if (isWordHtml(html)) return stripInlineColors(cleanWordHtml(html));
  if (LIBREOFFICE.test(html)) return stripInlineColors(cleanWordHtml(modernizeMarkup(html)));
  html = unwrapCodeBlocks(html);
  if (hasWordMath(html)) return stripInlineColors(cleanWordHtml(html));
  if (isGoogleDocsHtml(html)) return stripInlineColors(cleanGoogleDocsHtml(html));
  return stripInlineColors(html);
}
