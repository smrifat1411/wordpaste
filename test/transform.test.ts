import { describe, it, expect } from 'vitest';

import { transformPastedHTML } from '../src/index.js';

// Word's real clipboard shape for a list item: mso-list on the paragraph, the
// marker in a downlevel-revealed block Word tells us to ignore.
const item = (
  text: string,
  marker: string,
  { level = 1, list = 'l0' } = {},
) =>
  `<p class=MsoListParagraphCxSpMiddle style="mso-list:${list} level${level} lfo1">` +
  `<![if !supportLists]><span style="mso-list:Ignore">${marker}` +
  `<span style="font:7.0pt Times New Roman">&nbsp;&nbsp;</span></span><![endif]>` +
  `${text}</p>`;

const word = (body: string) =>
  `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>${body}</body></html>`;

// LaTeX appears twice: in `data-latex`, and as text so it degrades readably.
const inlineMath = (latex: string, text = latex) =>
  `<span data-type="inline-math" data-latex="${latex}">${text}</span>`;

describe('transformPastedHTML', () => {
  it('cleans a Word paste', () => {
    expect(
      transformPastedHTML(
        '<p class="MsoNormal" style="mso-bidi-font-size:11pt">hi<o:p></o:p></p>',
      ),
    ).toBe('<p>hi</p>');
  });

  it('converts equations', () => {
    expect(transformPastedHTML('<m:oMath><m:r>x</m:r></m:oMath>')).toBe(
      inlineMath('x'),
    );
  });

  it('catches bare MathML, which isWordHtml alone would miss', () => {
    expect(
      transformPastedHTML('<math><mfrac><mi>a</mi><mi>b</mi></mfrac></math>'),
    ).toBe(inlineMath('\\frac{a}{b}'));
  });

  it('leaves ordinary HTML alone apart from colour', () => {
    expect(
      transformPastedHTML('<p style="color:red;text-align:center">hi</p>'),
    ).toBe('<p style="text-align:center">hi</p>');
    expect(transformPastedHTML('<p><b>hi</b></p>')).toBe('<p><b>hi</b></p>');
  });

  it('ignores the second argument ProseMirror passes it', () => {
    const asProseMirrorCallsIt = transformPastedHTML as (
      html: string,
      view?: unknown,
    ) => string;

    expect(asProseMirrorCallsIt('<p>hi</p>', { some: 'view' })).toBe('<p>hi</p>');
  });
});

// Documented contract, not an oversight: sanitising is DOMPurify's job, and a
// half-done version here would be more dangerous than none. See SECURITY.md.
describe('does not sanitise', () => {
  const word = '<html xmlns:o="urn:schemas-microsoft-com:office:office"><p>hi</p>';

  it.each([
    ['script tag', '<script>alert(1)</script>'],
    ['event handler', '<b onclick="alert(1)">x</b>'],
    ['javascript: url', '<a href="javascript:alert(1)">x</a>'],
    ['iframe', '<iframe src="https://evil"></iframe>'],
  ])('leaves a %s alone', (_label, payload) => {
    expect(transformPastedHTML(word + payload)).toContain(payload);
  });

  it('drops a leading script only because parsing puts it in <head>', () => {
    // Not protection — do not rely on it. Anything after body content survives.
    expect(transformPastedHTML('<html xmlns:o="urn:schemas-microsoft-com:office:office"><script>alert(1)</script>')).toBe('');
  });
});

describe('no DOM globals beyond DOMParser', () => {
  // The documented server-side setup (README, Next.js) supplies `DOMParser` and
  // nothing else. Reading `Node.TEXT_NODE` there threw ReferenceError before any
  // parsing began, so every list and math paste crashed on the server.
  const withoutNodeGlobal = (fn: () => void) => {
    const saved = Reflect.get(globalThis, 'Node');
    Reflect.deleteProperty(globalThis, 'Node');
    try {
      fn();
    } finally {
      Reflect.set(globalThis, 'Node', saved);
    }
  };

  it('rebuilds a list with no global Node', () => {
    withoutNodeGlobal(() => {
      expect(transformPastedHTML(word(item('A', '1.')))).toBe(
        '<ol><li>A</li></ol>',
      );
    });
  });

  it('converts MathML with no global Node', () => {
    withoutNodeGlobal(() => {
      const out = transformPastedHTML(
        word('<p><math><mfrac><mi>a</mi><mi>b</mi></mfrac></math></p>'),
      );
      expect(out).toContain('\\frac{a}{b}');
    });
  });
});
