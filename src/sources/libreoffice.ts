import { cleanWordHtml } from './word.js';

const GENERATOR = /<meta name="generator" content="(?:LibreOffice|OpenOffice)/i;

export function isLibreOfficeHtml(html: string): boolean {
  return GENERATOR.test(html);
}

/** LibreOffice writes fonts, colours and alignment as HTML 3 tags and
 * attributes. Bring those up to date and the rest cleans up the way Word does. */
export function cleanLibreOfficeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  doc.querySelectorAll('font').forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  doc.querySelectorAll('[bgcolor]').forEach((el) => el.removeAttribute('bgcolor'));
  doc.querySelectorAll('p[align], h1[align], h2[align], h3[align], h4[align], h5[align], h6[align], td[align], th[align]').forEach((el) => {
    el.setAttribute('style', `text-align: ${el.getAttribute('align')}`);
    el.removeAttribute('align');
  });
  return cleanWordHtml(doc.body.innerHTML);
}
