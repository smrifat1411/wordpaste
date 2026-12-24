/** Inline styles: which to keep, and which to turn into tags. */

/** Keep only the inline styles that pass; drop the attribute when none do. */
export function filterStyles(doc: Document, keep: (property: string, value: string) => boolean): void {
  doc.querySelectorAll('[style]').forEach((el) => {
    const kept = (el.getAttribute('style') ?? '')
      .split(';')
      .map((decl) => decl.trim())
      .filter((decl) => {
        const colon = decl.indexOf(':');
        return colon > 0 && keep(decl.slice(0, colon).trim().toLowerCase(), decl.slice(colon + 1).trim());
      })
      .join('; ');

    if (kept) el.setAttribute('style', kept);
    else el.removeAttribute('style');
  });
}

export const isTextAlign = (property: string) => property === 'text-align';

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
export function applyInlineStyleAsTags(doc: Document, el: Element): void {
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
