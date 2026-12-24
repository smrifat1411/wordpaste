/**
 * Word → clean HTML paste transformer.
 *
 * Word copies produce HTML with:
 *   - OMML equations: <m:oMath>…</m:oMath> — Word's DEFAULT clipboard math format
 *     (per Microsoft's RichEdit HTML docs), the same OMML stored in a .docx.
 *   - MathML equations: inside <!--[if gte msEquation 12]><math>…</math><![endif]-->
 *     (older Word, or Word configured to copy MathML).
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

import { applyInlineStyleAsTags, filterStyles, isTextAlign } from '../styles.js';
import { mathNodeHtml } from '../math/math-node.js';
import { mathmlToLatex } from '../math/mathml-to-latex.js';
import { ommlToLatex } from '../math/omml-to-latex.js';
import { rebuildWordLists } from './word-lists.js';
import { replaceRenderedMath } from '../math/page-math.js';

// Node.TEXT_NODE / Node.ELEMENT_NODE by value. The `Node` global only exists in
// a real DOM, and the documented server-side setup supplies `DOMParser` alone —
// reading `Node.TEXT_NODE` there threw ReferenceError before any parsing began.
const TEXT_NODE = 3;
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

const ELEMENT_NODE = 1;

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

export function cleanWordHtml(html: string): string {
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
      mathNodeHtml(ommlToLatex(frag)),
    )
    .replace(/<m:oMath(?:\s[^>]*)?>[\s\S]*?<\/m:oMath>/g, (frag) =>
      mathNodeHtml(ommlToLatex(frag)),
    );

  // 3. Standalone MathML (Word configured to emit it, or an AI chat) → inline.
  processed = replaceRenderedMath(processed);
  processed = processed.replace(/<math[\s\S]*?<\/math>/gi, (mathml) => {
    const math = new DOMParser().parseFromString(mathml, 'text/html').querySelector('math');
    const latex = math ? mathmlToLatex(math) : '';
    return latex ? mathNodeHtml(latex) : '';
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

  filterStyles(doc, isTextAlign);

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
