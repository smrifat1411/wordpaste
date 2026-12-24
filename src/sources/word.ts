/**
 * Microsoft Word, Excel and Outlook.
 *
 * Equations are converted on the raw string, before the DOM pass: an HTML parser
 * lowercases tag names, and OMML is case-sensitive.
 */

import { parseHtml, TEXT_NODE, unwrap } from '../dom.js';
import { applyInlineStyleAsTags, filterStyles, isTextAlign } from '../styles.js';
import { mathNodeHtml } from '../math/math-node.js';
import { mathmlToLatex } from '../math/mathml-to-latex.js';
import { ommlToLatex } from '../math/omml-to-latex.js';
import { rebuildWordLists } from './word-lists.js';
import { replaceRenderedMath } from '../math/page-math.js';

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
 * Word wraps long lines inside a sentence. Browsers hide those newlines, but an
 * editor styled `white-space: pre-wrap` (Quill's default) shows them as line
 * breaks the author never typed (slab/quill#1979).
 */
function collapseSourceWhitespace(node: Node): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === TEXT_NODE) {
      // Not \s: that matches &nbsp; too, which Word uses for real spacing.
      (child as Text).data = (child as Text).data.replace(/[^\S\u00A0]+/g, ' ');
    } else if (!/^(?:PRE|TEXTAREA)$/.test(child.nodeName)) {
      collapseSourceWhitespace(child);
    }
  }
}

export function cleanWordHtml(html: string): string {
  // Word hides equations from old browsers in conditional comments. Uncover them.
  let processed = html.replace(
    /<!--\[if gte msEquation[^\]]*\]>([\s\S]*?)<!\[endif\]-->/gi,
    '$1',
  );

  // OMML. The paragraph form goes first, so the equation inside it is not converted twice.
  processed = processed
    .replace(/<m:oMathPara(?:\s[^>]*)?>[\s\S]*?<\/m:oMathPara>/g, (frag) =>
      mathNodeHtml(ommlToLatex(frag)),
    )
    .replace(/<m:oMath(?:\s[^>]*)?>[\s\S]*?<\/m:oMath>/g, (frag) =>
      mathNodeHtml(ommlToLatex(frag)),
    );

  // MathML, from Word when it is set to copy that, or from an AI chat.
  processed = replaceRenderedMath(processed);
  processed = processed.replace(/<math[\s\S]*?<\/math>/gi, (mathml) => {
    const math = parseHtml(mathml).querySelector('math');
    const latex = math ? mathmlToLatex(math) : '';
    return latex ? mathNodeHtml(latex) : '';
  });

  // The other conditional blocks: keep what the reader should see, drop the rest,
  // such as the picture Word adds as a fallback for each equation.
  processed = processed
    .replace(/<!--\[if[^\]]*\]>[\s\S]*?<!\[endif\]-->/gi, '')
    // List markers. `rebuildWordLists` reads the numbering from them.
    .replace(/<!\[if\s*!supportLists\s*\]>([\s\S]*?)<!\[endif\]>/gi, '$1')
    // Footnote and endnote references, so "[1]" still points at its note.
    .replace(
      /<!\[if\s*!support(?:Foot|End)notes\s*\]>([\s\S]*?)<!\[endif\]>/gi,
      '<sup>$1</sup>',
    )
    // Pictures: Word on Windows puts every plain <img> in one of these.
    .replace(/<!\[if\s*!vml\s*\]>([\s\S]*?)<!\[endif\]>/gi, '$1')
    .replace(/<!\[if[^\]]*\]>[\s\S]*?<!\[endif\]>/gi, '');

  const doc = parseHtml(processed);

  // What the reader was never meant to see: hidden text, review comments, and the
  // deleted side of tracked changes. Styles mark these, so do it before they go.
  doc.querySelectorAll('[style]').forEach((el) => {
    const style = el.getAttribute('style') ?? '';
    if (/display\s*:\s*none|mso-hide\s*:\s*all|mso-element\s*:\s*comment-list/i.test(style))
      el.remove();
  });
  doc.querySelectorAll('a[href^="#_msocom"], del').forEach((el) => el.remove());
  doc.querySelectorAll('ins').forEach(unwrap);

  // Reads the mso-list styles, so this too comes before they go.
  rebuildWordLists(doc);

  // Remaining namespace-prefixed elements (o:p, w:*, v:*, stray m:*).
  Array.from(doc.querySelectorAll('*'))
    .filter((el) => el.tagName.includes(':'))
    .forEach((el) => el.remove());

  // Excel keeps each cell's bold, italic, underline and alignment in a `.xlNN`
  // rule in <style>. Turn the rules into tags before the classes go.
  for (const [, cls, rule] of html.matchAll(/\.(xl\d+)\s*\{([^}]*)\}/g))
    doc.querySelectorAll(`.${cls}`).forEach((cell) => {
      cell.setAttribute('style', rule!);
      applyInlineStyleAsTags(doc, cell);
    });

  filterStyles(doc, isTextAlign);

  // Word's own classes. Any other class is the author's and stays.
  doc.querySelectorAll('[class]').forEach((el) => {
    if (/mso|spelle|grame|wordsection|^xl\d/i.test(el.getAttribute('class') ?? ''))
      el.removeAttribute('class');
  });

  // Empty bookmarks (_Toc, _Hlk, OLE_LINK) that nothing links to any more.
  doc.querySelectorAll('a[name]:not([href])').forEach((el) => {
    if (!el.textContent) el.remove();
  });

  // Pictures with a local path (file:///…) are dead links in a browser. `blob:`
  // stays, because Safari turns Word's local pictures into blobs the page can read.
  doc.querySelectorAll('img').forEach((el) => {
    if (!/^(https?:|data:|blob:)/i.test(el.getAttribute('src') ?? '')) el.remove();
    else el.removeAttribute('v:shapes'); // pointed at the VML shape, now gone
  });

  // Left empty when <o:p> went.
  doc.querySelectorAll('p:empty').forEach((el) => el.remove());

  // Every Word run is a <span>. Most are bare once the style and class are gone.
  Array.from(doc.querySelectorAll('span'))
    .filter((el) => el.attributes.length === 0)
    .forEach(unwrap);

  collapseSourceWhitespace(doc.body);

  return doc.body.innerHTML;
}
