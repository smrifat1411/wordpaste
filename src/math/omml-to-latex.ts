/**
 * OMML (Office Math Markup Language) → LaTeX.
 *
 * Word stores equations as OMML — both on the clipboard and inside a .docx
 * (`word/document.xml`). This walks the OMML tree and emits LaTeX that KaTeX or
 * MathJax renders.
 */

import { parseHtml } from '../dom.js';

const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

// Unicode math glyphs Word emits as plain runs → their LaTeX commands. Without
// this map KaTeX chokes on the raw codepoints (e.g. ×, ⇒, ∆).
const UNI: Record<string, string> = {
  '×': '\\times ',
  '÷': '\\div ',
  '⇒': '\\Rightarrow ',
  '⇔': '\\Leftrightarrow ',
  '→': '\\to ',
  '≥': '\\geq ',
  '≤': '\\leq ',
  '≠': '\\neq ',
  '±': '\\pm ',
  '∓': '\\mp ',
  '∞': '\\infty ',
  '∴': '\\therefore ',
  '∵': '\\because ',
  '≈': '\\approx ',
  '∝': '\\propto ',
  '·': '\\cdot ',
  '∙': '\\cdot ',
  '°': '^{\\circ}',
  π: '\\pi ',
  θ: '\\theta ',
  α: '\\alpha ',
  β: '\\beta ',
  γ: '\\gamma ',
  δ: '\\delta ',
  Δ: '\\Delta ',
  '∆': '\\Delta ',
  μ: '\\mu ',
  ρ: '\\rho ',
  σ: '\\sigma ',
  ω: '\\omega ',
  φ: '\\phi ',
  λ: '\\lambda ',
  Σ: '\\Sigma ',
  '∑': '\\sum ',
  '∫': '\\int ',
  '∏': '\\prod ',
  ' ': ' ',
  ' ': ' ', // thin / non-breaking space → ordinary space
};

// LaTeX-special ASCII that must be escaped when it appears as literal text.
const ESC: Record<string, string> = {
  '%': '\\%',
  '&': '\\&',
  '#': '\\#',
  _: '\\_',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
};

// <m:accPr><m:chr> holds the accent as a combining codepoint. Word omits the
// attribute entirely for a circumflex, so \hat doubles as the fallback.
export const ACCENT: Record<string, string> = {
  '\u0300': 'grave',
  '\u0301': 'acute',
  '\u0302': 'hat',
  '\u0303': 'tilde',
  '\u0304': 'bar',
  '\u0305': 'overline',
  '\u0306': 'breve',
  '\u0307': 'dot',
  '\u0308': 'ddot',
  '\u030C': 'check',
  '\u20D6': 'overleftarrow',
  '\u20D7': 'vec',
};

// Delimiter characters Word stores literally in <m:begChr>/<m:endChr>, which
// LaTeX will not accept raw after \left and \right. An empty string means
// "no delimiter this side", which LaTeX spells as a full stop.
const DELIM: Record<string, string> = {
  '': '.',
  '{': '\\{',
  '}': '\\}',
  '\u2016': '\\|',
  '\u230A': '\\lfloor',
  '\u230B': '\\rfloor',
  '\u2308': '\\lceil',
  '\u2309': '\\rceil',
  '\u27E8': '\\langle',
  '\u27E9': '\\rangle',
  '\u3008': '\\langle',
  '\u3009': '\\rangle',
};

export const delim = (ch: string): string => DELIM[ch] ?? ch;

/** For inside `\text{}`, where the maths commands of `UNI` are errors. */
export const escPlain = (s: string): string =>
  Array.from(s.replace(/\u00a0/g, ' '), (ch) => ESC[ch] ?? ch).join('');

export function escText(s: string): string {
  let o = '';
  for (const ch of s) o += UNI[ch] ?? ESC[ch] ?? ch;
  return o;
}

const kids = (el: Element, ln: string): Element[] =>
  Array.from(el.childNodes).filter(
    (n): n is Element => n.nodeType === 1 && (n as Element).localName === ln,
  );

const child = (el: Element, ln: string): Element | undefined => kids(el, ln)[0];

const attrVal = (el: Element): string =>
  el.getAttributeNS(M_NS, 'val') ?? el.getAttribute('val') ?? '';

function conv(node: Element): string {
  return Array.from(node.children, convertElement).join('');
}

function convertElement(el: Element): string {
  /** A child element, converted. Empty when Word left it out. */
  const part = (name: string): string => {
    const found = child(el, name);
    return found ? conv(found) : '';
  };
  /** A setting such as `<m:fPr><m:type m:val="lin"/></m:fPr>`. Undefined when absent. */
  const setting = (name: string): string | undefined => {
    const group = child(el, `${el.localName}Pr`);
    const found = group && child(group, name);
    return found && attrVal(found);
  };
  const script = (mark: string, name: string): string =>
    child(el, name) ? `${mark}{${part(name)}}` : '';

  switch (el.localName) {
    case 'r': {
      // The text sits in <m:t> or straight in the run, sometimes inside <i> or
      // <span>. `textContent` reads them all.
      const raw = el.textContent ?? '';
      // <m:nor/> marks upright text: units and words like "2.5 m" or "and".
      // Without \text{} they render as italic variables.
      return raw.trim() && setting('nor') !== undefined ? `\\text{${escPlain(raw)}}` : escText(raw);
    }
    case 'f': {
      // "noBar" is how Word writes a binomial, "lin" and "skw" use a slash.
      const type = setting('type');
      if (type === 'noBar') return `\\binom{${part('num')}}{${part('den')}}`;
      if (type === 'lin' || type === 'skw') return `${part('num')}/${part('den')}`;
      return `\\frac{${part('num')}}{${part('den')}}`;
    }
    case 'sSub':
      return `{${part('e')}}_{${part('sub')}}`;
    case 'sSup':
      return `{${part('e')}}^{${part('sup')}}`;
    case 'sSubSup':
      return `{${part('e')}}_{${part('sub')}}^{${part('sup')}}`;
    case 'rad': {
      const degree = part('deg');
      return `\\sqrt${degree && `[${degree}]`}{${part('e')}}`;
    }
    case 'd': {
      // Empty means "no bracket on this side", as on the open edge of a cases
      // block. Absent means the default, hence `??`.
      const inner = kids(el, 'e').map(conv).join(setting('sepChr') ?? ',');
      return `\\left${delim(setting('begChr') ?? '(')} ${inner} \\right${delim(setting('endChr') ?? ')')}`;
    }
    case 'nary': // ∑, ∫, ∏ …
      return `${escText(setting('chr') || '∫')}${script('_', 'sub')}${script('^', 'sup')}{${part('e')}}`;
    case 'func':
      return `${part('fName')}\\left(${part('e')}\\right)`;
    case 'limLow':
      return `${part('e')}_{${part('lim')}}`;
    case 'limUpp':
      return `${part('e')}^{${part('lim')}}`;
    case 'bar':
      return `\\${setting('pos') === 'bot' ? 'underline' : 'overline'}{${part('e')}}`;
    case 'acc':
      return `\\${ACCENT[setting('chr') ?? ''] ?? 'hat'}{${part('e')}}`;
    case 'sPre': // an isotope, such as {}_{6}^{14}C
      return `{}${script('_', 'sub')}${script('^', 'sup')}{${part('e')}}`;
    case 'eqArr': // several lines, aligned
      return `\\begin{aligned} ${kids(el, 'e').map(conv).join(' \\\\ ')} \\end{aligned}`;
    case 'm': {
      const rows = kids(el, 'mr').map((row) => kids(row, 'e').map(conv).join(' & '));
      return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
    }
    default:
      return conv(el); // a wrapper: go inside
  }
}

/**
 * Convert one Word equation to LaTeX.
 *
 * @param ommlFragment One `<m:oMath>` or `<m:oMathPara>` element, as a string.
 * @returns The LaTeX, or an empty string when the fragment cannot be read.
 */
export function ommlToLatex(ommlFragment: string): string {
  // Between the maths tags Word writes ordinary HTML, such as <span lang=EN-US>
  // and &nbsp;. One of those is enough to make the XML parser give up.
  const xml = ommlFragment
    .replace(/<(?!\/?[mw]:)[^>]*>/g, '')
    .replace(/&(?!(?:amp|lt|gt|quot|apos);)\w+;/g, (entity) => parseHtml(entity).body.textContent ?? '');
  const doc = new DOMParser().parseFromString(
    `<root xmlns:m="${M_NS}" xmlns:w="${W_NS}">${xml}</root>`,
    'application/xml',
  );
  return doc.querySelector('parsererror') ? '' : conv(doc.documentElement).trim();
}
