/** LibreOffice and OpenOffice Writer. */

import { parseHtml, unwrap } from '../dom.js';
import { cleanWordHtml } from './word.js';

const GENERATOR = /<meta name="generator" content="(?:LibreOffice|OpenOffice)/i;

// Not `table[align]`: there it places the table and says nothing about the text.
const ALIGNED = ':is(p, h1, h2, h3, h4, h5, h6, td, th)[align]';

export function isLibreOfficeHtml(html: string): boolean {
  return GENERATOR.test(html);
}

/**
 * LibreOffice writes fonts, colours and alignment as HTML 3 tags and attributes.
 * Bring those up to date and the rest cleans up the way Word does.
 */
export function cleanLibreOfficeHtml(html: string): string {
  const doc = parseHtml(html);

  doc.querySelectorAll('font').forEach(unwrap);
  doc.querySelectorAll('[bgcolor]').forEach((el) => el.removeAttribute('bgcolor'));
  doc.querySelectorAll(ALIGNED).forEach((el) => {
    el.setAttribute('style', `text-align: ${el.getAttribute('align')}`);
    el.removeAttribute('align');
  });
  return cleanWordHtml(doc.body.innerHTML);
}
