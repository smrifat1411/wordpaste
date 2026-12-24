import { cleanLibreOfficeHtml, isLibreOfficeHtml } from './sources/libreoffice.js';
import { cleanGoogleDocsHtml, isGoogleDocsHtml } from './sources/google-docs.js';
import { cleanWordHtml, isWordHtml } from './sources/word.js';
import { hasWordMath } from './math/page-math.js';
import { cleanWebPageHtml } from './sources/web-page.js';
import { unwrapCodeBlocks } from './sources/ai-chat.js';

/**
 * Clean HTML pasted from Word, Google Docs, an AI chat or any other page.
 *
 * Named after ProseMirror's editor prop, so it can be passed by reference.
 * It does not make untrusted HTML safe; see SECURITY.md.
 *
 * @param html The clipboard's `text/html`.
 * @returns HTML with real lists, tables and headings, and without the other app's look.
 * @example
 * new Editor({ editorProps: { transformPastedHTML } });
 */
export function transformPastedHTML(html: string): string {
  if (isWordHtml(html)) return cleanWordHtml(html);
  if (isLibreOfficeHtml(html)) return cleanLibreOfficeHtml(html);
  if (isGoogleDocsHtml(html)) return cleanGoogleDocsHtml(html);

  html = unwrapCodeBlocks(html);
  return hasWordMath(html) ? cleanWordHtml(html) : cleanWebPageHtml(html);
}
