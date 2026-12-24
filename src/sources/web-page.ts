/** Any page without a cleaner of its own. */

import { parseHtml } from '../dom.js';
import { filterStyles } from '../styles.js';

// What the writer meant by a style. Everything else is the other app's look.
const MEANINGFUL = new Set([
  'text-align',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-decoration-line',
  'vertical-align',
  'white-space',
  'list-style-type',
  'direction',
  'width',
  'height',
]);

// Chrome spells out defaults too. Left in, `font-style: normal` would undo a real `<i>`.
// `pre-wrap` is how chat apps show ordinary text; only `pre` means code.
const DEFAULT_VALUE = /^(?:normal|400|none|baseline|start|auto|ltr|pre-wrap)\b/i;

/**
 * Drop the look a web page copies along with its text: Chrome writes out fonts,
 * sizes, margins and colours on every element. A copy from inside a ProseMirror
 * editor holds only styles that editor wrote, so there just the colours go.
 */
export function cleanWebPageHtml(html: string): string {
  if (!html.includes('style')) return html;

  const doc = parseHtml(html);
  const fromEditor = doc.querySelector('[data-pm-slice]') !== null;
  filterStyles(doc, (property, value) =>
    fromEditor
      ? !/^(?:background(?:-color)?|color)$/.test(property)
      : MEANINGFUL.has(property) && !DEFAULT_VALUE.test(value),
  );
  return doc.body.innerHTML;
}
