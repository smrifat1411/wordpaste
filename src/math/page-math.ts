import { mathNodeHtml } from './math-node.js';
import { mathmlToLatex } from './mathml-to-latex.js';

// Chat apps that leave the LaTeX in an attribute: ChatGPT, Gemini, Doubao.
const MATH_SOURCE =
  /\sdata-math-source=|class="(?:[^"<>]{0,200}\s)?math-(?:inline|block)\b[^<>]{0,300}\sdata-math=|\s(?:data-custom-)?copy-text="\s*(?:\\[([]|\$)/;

/**
 * True when the paste carries recoverable math — OMML, Word's msEquation
 * fallback, or bare MathML. Use it to decide whether the conversion is worth
 * running, and to catch pages with no `mso-` markers. Do not use
 * it to skip pasted images: the rasterized equation and the author's real
 * figures arrive in the same `clipboardData.files` list, indistinguishable.
 */
export function hasWordMath(html: string): boolean {
  return /<m:oMath|\[if gte msEquation|<math[\s>]/i.test(html) || MATH_SOURCE.test(html);
}

/**
 * Pages draw equations with KaTeX, whose glyphs are useless as text. Next to them
 * is the LaTeX in an attribute (ChatGPT, Gemini, Doubao), or MathML (Claude,
 * DeepSeek, Grok). Swap the whole thing for one math node. Kimi sends the glyphs
 * and nothing else, so there is no equation to recover there.
 */
const RENDERED_MATH =
  '[data-math-source], .math-block[data-math], .math-inline[data-math], ' +
  '[data-custom-copy-text], [copy-text], .katex-display, .katex';

function latexOf(el: Element): string {
  const source = el.getAttribute('data-math-source') ?? el.getAttribute('data-math');
  if (source) return source.trim();

  const copy = el.getAttribute('data-custom-copy-text') ?? el.getAttribute('copy-text') ?? '';
  const delimited = /^\s*(?:\\\(|\\\[|\${1,2})([\s\S]+?)(?:\\\)|\\\]|\${1,2})\s*$/.exec(copy);
  if (delimited) return delimited[1]!.trim();

  const math = el.querySelector('math');
  return math ? mathmlToLatex(math) : '';
}

export function replaceRenderedMath(html: string): string {
  if (!/\bkatex\b/.test(html) && !MATH_SOURCE.test(html)) return html;

  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll(RENDERED_MATH).forEach((el) => {
    if (!doc.contains(el)) return;
    const latex = latexOf(el);
    if (latex) el.outerHTML = mathNodeHtml(latex);
  });
  return doc.body.innerHTML;
}
