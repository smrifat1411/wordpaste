import { cleanLibreOfficeHtml, isLibreOfficeHtml } from './sources/libreoffice.js';
import { cleanGoogleDocsHtml, isGoogleDocsHtml } from './sources/google-docs.js';
import { cleanWordHtml, isWordHtml } from './sources/word.js';
import { hasWordMath } from './math/page-math.js';
import { stripPageStyles } from './sources/web-page.js';
import { unwrapCodeBlocks } from './sources/ai-chat.js';

/**
 * Clean a paste. Works out which app it came from.
 *
 * Named after ProseMirror's editor prop so it can be passed by reference;
 * Tiptap takes the same prop via `editorProps`. No options for that reason.
 */
export function transformPastedHTML(html: string): string {
  if (isWordHtml(html)) return cleanWordHtml(html);
  if (isLibreOfficeHtml(html)) return cleanLibreOfficeHtml(html);
  if (isGoogleDocsHtml(html)) return cleanGoogleDocsHtml(html);

  html = unwrapCodeBlocks(html);
  return hasWordMath(html) ? cleanWordHtml(html) : stripPageStyles(html);
}
