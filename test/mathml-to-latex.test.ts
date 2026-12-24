import { describe, it, expect } from 'vitest';
import katex from 'katex';

import { hasWordMath, transformPastedHTML } from '../src/index.js';

// Chrome leaves KaTeX's <annotation> behind when it copies, so tests drop it too.
const copied = (tex: string, displayMode = false) =>
  katex.renderToString(tex, { displayMode }).replace(/<annotation[\s\S]*?<\/annotation>/, '');

const latexOf = (html: string) =>
  new DOMParser()
    .parseFromString(transformPastedHTML(html), 'text/html')
    .querySelector('[data-latex]')
    ?.getAttribute('data-latex');

describe('equations copied from a page that renders them with KaTeX', () => {
  it.each([
    [String.raw`v=\frac{d}{t}`, String.raw`v=\frac{d}{t}`],
    [String.raw`\sum_{i=1}^{n} i`, String.raw`\sum_{i=1}^{n}i`],
    [String.raw`\int_0^1 x^2\,dx`, String.raw`\int_{0}^{1}x^{2}\,dx`],
    [String.raw`\lim_{x\to 0}\sin x`, String.raw`\lim_{x\to 0}\sin x`],
    [String.raw`\hat{x}+\bar{y}+\vec{F}`, String.raw`\hat{x}+\bar{y}+\vec{F}`],
    [String.raw`\widehat{ABC}`, String.raw`\widehat{ABC}`],
    [String.raw`\underbrace{a+b}_{n}`, String.raw`\underbrace{a+b}_{n}`],
    [String.raw`\mathbb{R}`, String.raw`\mathbb{R}`],
    [String.raw`\binom{n}{k}`, String.raw`\binom{n}{k}`],
    [String.raw`\{1,2\}`, String.raw`\{1,2\}`],
    [String.raw`100\%`, String.raw`100\%`],
    [String.raw`f'(x)`, String.raw`f'(x)`],
    [String.raw`\text{if } x`, String.raw`\text{if }x`],
    [
      String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`,
      String.raw`\begin{pmatrix}a & b \\ c & d\end{pmatrix}`,
    ],
    [
      String.raw`\begin{cases}x&x>0\\0&y\end{cases}`,
      String.raw`\begin{cases}x & x>0 \\ 0 & y\end{cases}`,
    ],
  ])('%s', (tex, expected) => {
    const out = latexOf(`<p>${copied(tex, true)}</p>`)!;
    expect(out).toBe(expected);
    expect(() => katex.renderToString(out, { throwOnError: true })).not.toThrow();
  });

  it('leaves one node and none of the drawn glyphs', () => {
    expect(transformPastedHTML(`<p>Speed is ${copied('x^2')} here</p>`)).toBe(
      '<p>Speed is <span data-type="inline-math" data-latex="x^{2}">x^{2}</span> here</p>',
    );
  });

  it('uses the TeX source when the browser kept it', () => {
    expect(latexOf(`<p>${katex.renderToString(String.raw`\tfrac12`)}</p>`)).toBe(
      String.raw`\tfrac12`,
    );
  });

  it("reads Gemini's data-math, but not anyone else's", () => {
    const gemini = '<p><span class="math-inline" data-math="E=mc^2"><b>E</b></span></p>';
    expect(latexOf(gemini)).toBe('E=mc^2');
    expect(hasWordMath(gemini)).toBe(true);

    const own = '<span data-math="x" style="font-size: 20px">x</span>';
    expect(transformPastedHTML(own)).toBe(own);
  });

  it("reads Doubao's copy text, and ignores copy text that is not maths", () => {
    const span = (t: string) => `<p><span data-custom-copy-text="${t}"><b>x</b></span></p>`;
    expect(latexOf(span(String.raw`\(x^2\)`))).toBe('x^2');
    expect(transformPastedHTML(span('hello'))).toBe(span('hello'));
  });

  it('reads LaTeX written straight into <math>, as Qwen does', () => {
    expect(
      latexOf(String.raw`<span class="katex"><math>\frac{a}{b}</math><i>ab</i></span>`),
    ).toBe(String.raw`\frac{a}{b}`);
  });

  it('keeps an equation whose MathML contains &nbsp;', () => {
    expect(latexOf('<math><mi>a</mi><mtext>&nbsp;or&nbsp;</mtext><mi>b</mi></math>')).toBe(
      String.raw`a\text{ or }b`,
    );
  });
});

describe('code blocks', () => {
  it('drops the toolbar around the code', () => {
    expect(
      transformPastedHTML(
        '<pre><div><div>python</div><button>Copy code</button><div><code class="language-python">a\n  b</code></div></div></pre>',
      ),
    ).toBe('<pre><code class="language-python">a\n  b</code></pre>');
  });

  it('drops a header that sits beside the <pre>', () => {
    expect(
      transformPastedHTML(
        '<div class="md-code-block"><div><span>bash</span><div>Copy</div></div><pre>pwd\n</pre></div>',
      ),
    ).toBe('<pre>pwd\n</pre>');
    expect(
      transformPastedHTML(
        '<div><div>bash<button>Copy</button></div><div><pre><code>pwd</code></pre></div></div>',
      ),
    ).toBe('<pre><code>pwd</code></pre>');
  });

  it('keeps text near code when there is no toolbar', () => {
    for (const html of [
      '<div>Figure 1<pre><code>a</code></pre></div>',
      '<ul><li>Run this<pre><code>a</code></pre></li></ul>',
      '<div><p>Intro</p><pre><code>a</code></pre><button>Send</button></div>',
    ])
      expect(transformPastedHTML(html)).toBe(html);
  });

  it('leaves a <pre> with one <code> per line alone', () => {
    const lines = '<pre><div><code>a</code></div><div><code>b</code></div></pre>';
    expect(transformPastedHTML(lines)).toBe(lines);
  });
});
