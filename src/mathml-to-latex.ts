import { ACCENT, delim, escText } from './omml-to-latex.js';

/**
 * MathML → LaTeX, for LibreOffice, older Word, and pages that render maths with
 * KaTeX. Chrome drops KaTeX's hidden TeX source when it copies, so the MathML is
 * usually all that is left to read.
 */

const FUNCTIONS =
  /^(?:arc(?:cos|sin|tan)|cosh?|coth?|csc|deg|det|dim|exp|gcd|hom|inf|ker|lg|lim|liminf|limsup|ln|log|max|min|Pr|sec|sinh?|sup|tanh?)$/;

const TAKES_LIMITS =
  /^(?:\\(?:sum|prod|int|lim|liminf|limsup|max|min|sup|inf|det|gcd|Pr)|[∐⋀⋁⋂⋃⨀⨁⨂∬∭∮])$/;

const VARIANT: Record<string, string> = {
  bold: 'mathbf',
  'bold-italic': 'boldsymbol',
  'double-struck': 'mathbb',
  fraktur: 'mathfrak',
  monospace: 'mathtt',
  normal: 'mathrm',
  'sans-serif': 'mathsf',
  script: 'mathcal',
};

const SPACE: Record<string, string> = {
  '\u2003': '\\quad ',
  '\u2004': '\\;',
  '\u2005': '\\:',
  '\u2009': '\\,',
  '\u00a0': '\\ ',
};

const OPERATOR: Record<string, string> = {
  '−': '-',
  '′': "'",
  '″': "''",
  '∥': '\\|',
  '∣': '|',
};

// MathML spells accents with spacing characters where Word uses combining ones.
const OVER: Record<string, string> = {
  '^': 'hat',
  ˆ: 'hat',
  '~': 'tilde',
  '˜': 'tilde',
  ˉ: 'bar',
  '¯': 'overline',
  '‾': 'overline',
  '˙': 'dot',
  '¨': 'ddot',
  '´': 'acute',
  '`': 'grave',
  '˘': 'breve',
  ˇ: 'check',
  '→': 'vec',
  '⃗': 'vec',
  '⏞': 'overbrace',
};
const UNDER: Record<string, string> = { '‾': 'underline', _: 'underline', '⏟': 'underbrace' };
const WIDE: Record<string, string> = {
  hat: 'widehat',
  tilde: 'widetilde',
  bar: 'overline',
  vec: 'overrightarrow',
};
const ARROW: Record<string, string> = { '\\to': 'xrightarrow', '←': 'xleftarrow' };
const MATRIX: Record<string, string> = {
  '()': 'pmatrix',
  '[]': 'bmatrix',
  '||': 'vmatrix',
  '∣∣': 'vmatrix',
  '∥∥': 'Vmatrix',
  '{': 'cases',
};

const fence = (ch: string): string => OPERATOR[ch] ?? delim(ch);
const textOf = (el: Element | undefined): string =>
  (el?.textContent ?? '').replace(/[\u2061-\u2064\u200b]/g, '').trim();
const all = (nodes: Element[]): string => nodes.map(convert).join('');
const at = (el: Element, i: number): string => (el.children[i] ? convert(el.children[i]) : '');

/** The base of a script: one symbol stands alone, anything longer is braced. */
const base = (latex: string): string =>
  /^(?:[^\\{}^_]|\\[a-zA-Z]+|\\[^a-zA-Z])$/.test(latex.trim()) ? latex.trim() : `{${latex}}`;

function scripts(el: Element, sub: string, sup: string): string {
  const first = at(el, 0);
  if (sup && /^'+$/.test(sup)) return base(first) + (sub && `_{${sub}}`) + sup;
  return base(first) + (sub && `_{${sub}}`) + (sup && `^{${sup}}`);
}

function limits(el: Element, under?: Element, over?: Element): string {
  const latex = at(el, 0);
  const core = latex.trim();
  const sub = under ? convert(under) : '';
  const sup = over ? convert(over) : '';
  const wrap = /^\\operatorname\{/.test(core);

  if (TAKES_LIMITS.test(core) || wrap || /^\\(?:under|over)brace\{/.test(core))
    return (
      (wrap ? core.replace('operatorname', 'operatorname*') : core) +
      (sub && `_{${sub}}`) +
      (sup && `^{${sup}}`)
    );
  if (ARROW[core]) return `\\${ARROW[core]}${sub && `[${sub}]`}{${sup}}`;

  const accent = OVER[textOf(over)] ?? ACCENT[textOf(over)];
  const below = UNDER[textOf(under)];
  let out = latex;
  if (accent)
    out = `\\${(textOf(el.children[0]).length > 1 && WIDE[accent]) || accent}{${core}}`;
  else if (over) out = `\\overset{${sup}}{${out}}`;
  if (below) out = `\\${below}{${out}}`;
  else if (under) out = `\\underset{${sub}}{${out}}`;
  return out;
}

function table(el: Element, env: string): string {
  const rows = Array.from(el.children).map((row) =>
    Array.from(row.children).map(convert).join(' & '),
  );
  return `\\begin{${env}}${rows.join(' \\\\ ')}\\end{${env}}`;
}

function row(el: Element): string {
  const items = Array.from(el.children);
  const open = items[0];
  // KaTeX writes `cases` as a brace and a table, with no closing fence at all.
  if (items.length === 2 && textOf(open) === '{' && items[1]!.localName === 'mtable')
    return table(items[1]!, 'cases');

  const close = items[items.length - 1];
  const isFence = (e?: Element) => e?.localName === 'mo' && e.getAttribute('fence') === 'true';
  if (items.length < 3 || !isFence(open) || !isFence(close)) return all(items);

  const [left, right] = [textOf(open), textOf(close)];
  const inner = items.slice(1, -1);
  if (inner.length === 1) {
    let only = inner[0]!;
    while (/^m(?:row|style)$/.test(only.localName) && only.children.length === 1)
      only = only.children[0]!;
    const env = MATRIX[left + right];
    if (only.localName === 'mtable' && env) return table(only, env);
    if (left + right === '()' && isStack(only)) return `\\binom{${at(only, 0)}}{${at(only, 1)}}`;
  }
  return `\\left${fence(left)} ${all(inner)}\\right${fence(right)} `;
}

const isStack = (el: Element): boolean =>
  el.localName === 'mfrac' && /^0(?:px|em|pt)?$/.test(el.getAttribute('linethickness') ?? '');

function convert(el: Element): string {
  const text = textOf(el);
  switch (el.localName) {
    case 'semantics':
      return at(el, 0);

    case 'mi': {
      if (FUNCTIONS.test(text)) return `\\${text} `;
      if (/^[a-z]{2,}$/i.test(text)) return `\\operatorname{${text}}`;
      const variant = VARIANT[el.getAttribute('mathvariant') ?? ''];
      return variant && /^[a-z\d]$/i.test(text) ? `\\${variant}{${text}}` : (OPERATOR[text] ?? escText(text));
    }

    case 'mn': {
      const variant = VARIANT[el.getAttribute('mathvariant') ?? ''];
      return variant ? `\\${variant}{${escText(text)}}` : escText(text);
    }

    case 'mo':
      return OPERATOR[text] ?? escText(text);

    case 'mtext': {
      const raw = el.textContent ?? '';
      if (raw.trim()) return `\\text{${escText(raw.replace(/\u00a0/g, ' '))}}`;
      return Array.from(raw, (ch) => SPACE[ch] ?? '').join('');
    }

    case 'mspace': {
      const em = parseFloat(el.getAttribute('width') ?? '0');
      return em >= 2 ? '\\qquad ' : em >= 1 ? '\\quad ' : em > 0.25 ? '\\;' : em > 0 ? '\\,' : ' ';
    }

    case 'mfrac':
      return isStack(el)
        ? `{${at(el, 0)} \\atop ${at(el, 1)}}`
        : `\\frac{${at(el, 0)}}{${at(el, 1)}}`;

    case 'msup':
      return scripts(el, '', at(el, 1));
    case 'msub':
      return scripts(el, at(el, 1), '');
    case 'msubsup':
      return scripts(el, at(el, 1), at(el, 2));

    case 'munder':
      return limits(el, el.children[1]);
    case 'mover':
      return limits(el, undefined, el.children[1]);
    case 'munderover':
      return limits(el, el.children[1], el.children[2]);

    case 'msqrt':
      return `\\sqrt{${all(Array.from(el.children))}}`;
    case 'mroot':
      return `\\sqrt[${at(el, 1)}]{${at(el, 0)}}`;

    case 'mphantom':
      return `\\phantom{${all(Array.from(el.children))}}`;

    case 'menclose': {
      const inner = all(Array.from(el.children));
      return el.getAttribute('notation') === 'box' ? `\\boxed{${inner}}` : inner;
    }

    case 'mfenced': {
      const items = Array.from(el.children).map(convert);
      const open = delim(el.getAttribute('open') ?? '(');
      const close = delim(el.getAttribute('close') ?? ')');
      return `\\left${open} ${items.join(el.getAttribute('separators') ?? ',')}\\right${close} `;
    }

    case 'mtable':
      return table(el, /^right left/.test(el.getAttribute('columnalign') ?? '') ? 'aligned' : 'matrix');

    default:
      return el.children.length ? row(el) : escText(text);
  }
}

/** LaTeX for a `<math>` element: its own TeX source if it kept one, else rebuilt. */
export function mathmlToLatex(math: Element): string {
  const source = math.querySelector('annotation[encoding="application/x-tex"]');
  // Qwen writes the LaTeX straight into <math>, as text.
  const text = math.children.length ? row(math) : (math.textContent ?? '');
  return (source?.textContent ?? text).trim();
}
