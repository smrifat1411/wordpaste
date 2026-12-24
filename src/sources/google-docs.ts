/** Google Docs and Google Sheets. */

import { parseHtml, unwrap } from '../dom.js';
import { applyInlineStyleAsTags, filterStyles, isTextAlign } from '../styles.js';

export function isGoogleDocsHtml(html: string): boolean {
  return html.includes('docs-internal-guid') || html.includes('<google-sheets-html-origin');
}

/** CSS list style → the `type` of an `<ol>`. */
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
  const doc = parseHtml(html);

  // Docs wraps the whole paste in <b style="font-weight:normal">. Unwrap it
  // FIRST — strip the style and a bare <b> makes everything bold.
  // Sheets wraps the table in <google-sheets-html-origin> and floats every
  // link inside two <div>s; both go the same way.
  doc
    .querySelectorAll(
      'b[id^="docs-internal-guid"], b[style*="font-weight:normal"], google-sheets-html-origin, td div',
    )
    .forEach(unwrap);
  // Sheets ships a <style> for cell borders inside the fragment. Editors drop
  // it; a plain contenteditable would insert it and border every table.
  doc.querySelectorAll('style').forEach((el) => el.remove());
  // Sheets underlines and colours a link cell as a whole; the link is the
  // underline. The cell's alignment goes with it.
  doc.querySelectorAll('td > a').forEach((link) => {
    link.removeAttribute('class');
    link.parentElement!.removeAttribute('style');
  });

  doc.querySelectorAll('br.Apple-interchange-newline').forEach((el) => el.remove());

  nestDocsLists(doc);
  // Not list items: their text has its own styles, and a tag here would reach nested lists.
  doc.querySelectorAll('[style]:not(li)').forEach((el) => applyInlineStyleAsTags(doc, el));

  filterStyles(doc, isTextAlign);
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
