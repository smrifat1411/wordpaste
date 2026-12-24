/** Code blocks from AI chats. Their equations are in `math/page-math.ts`. */

import { parseHtml, TEXT_NODE } from '../dom.js';

const BUTTON = 'button, [role="button"]';

// The wrappers of Gemini, DeepSeek, Kimi and Claude, in that order.
const CODE_BOX =
  'code-block, .md-code-block, .segment-code, [role="group"][aria-label="Code"], [role="group"][aria-label$=" code"]';

/**
 * Chat apps put a language label and a Copy button around the code, or inside the
 * `<pre>` itself. Keep the code and drop the rest.
 */
export function unwrapCodeBlocks(html: string): string {
  if (!/<pre[\s>]/i.test(html)) return html;

  const doc = parseHtml(html);
  const hasButtons = doc.querySelector(BUTTON) !== null;
  let changed = false;
  doc.querySelectorAll('pre').forEach((pre) => {
    const code = pre.querySelectorAll('code');
    if (code.length === 1 && code[0]!.closest('pre div')) {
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
  // Bare text beside the code is a sentence. Labels sit in an element of their own.
  if (Array.from(box.childNodes).some((n) => n.nodeType === TEXT_NODE && n.textContent!.trim())) return null;
  const around = (box.textContent ?? '').length - (pre.textContent ?? '').length;
  return around <= 40 ? box : null;
}
