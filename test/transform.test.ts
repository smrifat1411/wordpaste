import { describe, it, expect } from 'vitest';

import { hasWordMath, transformPastedHTML } from '../src/index.js';
import { cleanGoogleDocsHtml, isGoogleDocsHtml } from '../src/sources/google-docs.js';
import { cleanWordHtml, isWordHtml } from '../src/sources/word.js';

// LaTeX appears twice: in `data-latex`, and as text so it degrades readably.
const inlineMath = (latex: string, text = latex) =>
  `<span data-type="inline-math" data-latex="${latex}">${text}</span>`;

describe('isWordHtml', () => {
  it('matches Word/Office clipboard markers', () => {
    expect(isWordHtml('<html xmlns:o="urn:schemas-microsoft-com:office">')).toBe(
      true,
    );
    expect(isWordHtml('<p style="mso-bidi-font-size:11pt">x</p>')).toBe(true);
    expect(isWordHtml('<!--[if gte mso 9]><xml><![endif]-->')).toBe(true);
  });

  it('does not match ordinary HTML', () => {
    expect(isWordHtml('<p>hello <b>world</b></p>')).toBe(false);
  });
});

describe('hasWordMath', () => {
  it('is true for OMML and for the msEquation fallback block', () => {
    expect(hasWordMath('<m:oMath><m:r>x</m:r></m:oMath>')).toBe(true);
    expect(hasWordMath('<!--[if gte msEquation 12]><math/><![endif]-->')).toBe(
      true,
    );
  });

  it('is true for bare MathML, which carries no mso- markers at all', () => {
    // No Word markers here; `isWordHtml` cannot see it.
    expect(isWordHtml('<math><mi>x</mi></math>')).toBe(false);
    expect(hasWordMath('<math><mi>x</mi></math>')).toBe(true);
    expect(hasWordMath('<math xmlns="http://www.w3.org/1998/Math/MathML"/>')).toBe(true);
  });

  it('is false for a Word paste with no equations', () => {
    expect(hasWordMath('<p class="MsoNormal">plain text</p>')).toBe(false);
  });

  it('does not match words that merely start with "math"', () => {
    expect(hasWordMath('<p>mathematics is hard</p>')).toBe(false);
    expect(hasWordMath('<div class="mathjax">x</div>')).toBe(false);
  });
});

describe('cleanWordHtml', () => {
  it('converts OMML to an editable math node', () => {
    expect(cleanWordHtml('<p><m:oMath><m:r>x</m:r></m:oMath></p>')).toBe(
      `<p>${inlineMath('x')}</p>`,
    );
  });

  it('converts a display equation (oMathPara) inline, not as a block band', () => {
    expect(
      cleanWordHtml('<m:oMathPara><m:oMath><m:r>x</m:r></m:oMath></m:oMathPara>'),
    ).toBe(inlineMath('x'));
  });

  it('converts standalone MathML', () => {
    expect(
      cleanWordHtml('<math><mfrac><mi>a</mi><mi>b</mi></mfrac></math>'),
    ).toBe(inlineMath('\\frac{a}{b}'));
  });

  it('unwraps the msEquation conditional comment so its math is converted', () => {
    expect(
      cleanWordHtml(
        '<!--[if gte msEquation 12]><math><mi>x</mi></math><![endif]-->',
      ),
    ).toBe(inlineMath('x'));
  });

  it("drops Word's rasterized equation fallback instead of keeping a picture", () => {
    // Word pairs every equation with a downlevel <![if !msEquation]> image.
    const html =
      '<m:oMath><m:r>x</m:r></m:oMath>' +
      '<![if !msEquation]><img src="https://cdn/equation.png"><![endif]>';
    expect(cleanWordHtml(html)).toBe(inlineMath('x'));
  });

  it('strips inline styles and mso-* classes', () => {
    expect(
      cleanWordHtml(
        '<p class="MsoNormal" style="mso-bidi-font-size:11pt">hi</p>',
      ),
    ).toBe('<p>hi</p>');
  });

  it('keeps text-align, which is layout the author chose', () => {
    expect(
      cleanWordHtml(
        '<p class="MsoNormal" style="text-align:center;mso-pagination:widow-orphan">title</p>',
      ),
    ).toBe('<p style="text-align:center">title</p>');
  });

  it('drops colour, font and size even when they sit beside text-align', () => {
    const out = cleanWordHtml(
      '<p style="text-align:right;color:red;font-family:Calibri;font-size:20pt">x</p>',
    );

    expect(out).toContain('text-align:right');
    expect(out).not.toMatch(/color|font-family|font-size/);
  });

  it('removes the attribute entirely when nothing survives', () => {
    expect(cleanWordHtml('<p style="mso-pagination:widow-orphan">x</p>')).toBe(
      '<p>x</p>',
    );
  });

  it('keeps a non-mso class', () => {
    expect(cleanWordHtml('<p class="intro">hi</p>')).toBe(
      '<p class="intro">hi</p>',
    );
  });

  it('removes namespace-prefixed leftovers such as <o:p>', () => {
    expect(cleanWordHtml('<p>a<o:p></o:p></p>')).toBe('<p>a</p>');
  });

  it('drops dead file:// images but keeps real ones', () => {
    expect(
      cleanWordHtml(
        '<img src="file:///C:/Users/x/clip.png"><img src="https://cdn/real.png">',
      ),
    ).toBe('<img src="https://cdn/real.png">');
  });

  it("keeps the <img> Word hides in its !vml block, whatever the src scheme", () => {
    // Word for Windows: VML shape for Word, plain <img> for everyone else.
    const html =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><p>' +
      '<!--[if gte vml 1]><v:shape id="Picture_x0020_2" o:spid="_x0000_i1025">' +
      '<v:imagedata src="file:///C:/x.png"/></v:shape><![endif]-->' +
      '<![if !vml]><img width=372 height=248 src="data:image/png;base64,AAAA" v:shapes="Picture_x0020_2"><![endif]>' +
      '</p></body></html>';
    expect(cleanWordHtml(html)).toBe(
      '<p><img width="372" height="248" src="data:image/png;base64,AAAA"></p>',
    );
  });

  it('keeps blob: images, which is how Safari delivers Word pictures', () => {
    const html = word('<p><img src="blob:https://app.test/1234"><img src="file:///C:/x.png"></p>');
    expect(cleanWordHtml(html)).toBe('<p><img src="blob:https://app.test/1234"></p>');
  });

  it('escapes a LaTeX "<" so the fallback text cannot open a bogus tag', () => {
    // Assert the parsed result, not the raw string: HTML attribute
    // serialisation does not escape "<", so a DOM round-trip rewrites it back.
    const out = cleanWordHtml('<m:oMath><m:r>x&lt;y</m:r></m:oMath>');
    const el = new DOMParser()
      .parseFromString(out, 'text/html')
      .querySelector('[data-latex]');

    expect(el?.getAttribute('data-latex')).toBe('x<y');
    expect(el?.textContent).toBe('x<y');
    expect(el?.children.length).toBe(0);
  });
});

describe('styles from an ordinary page', () => {
  it('drops the look and keeps what the writer meant', () => {
    expect(
      transformPastedHTML(
        '<p style="color: red; font-family: Arial; font-size: 17px; margin: 0; text-align: center"><span style="font-weight: 700; letter-spacing: normal">x</span></p>',
      ),
    ).toBe('<p style="text-align: center"><span style="font-weight: 700">x</span></p>');
  });

  it("keeps an editor's own styles when copying inside it, except colour", () => {
    expect(
      transformPastedHTML('<p data-pm-slice="1 1 []" style="font-size: 20px; color: red">x</p>'),
    ).toBe('<p data-pm-slice="1 1 []" style="font-size: 20px">x</p>');
  });

  it('drops defaults the browser spelled out, which would undo real tags', () => {
    expect(transformPastedHTML('<i style="font-style: normal; font-weight: 400">x</i>')).toBe('<i>x</i>');
  });

  it('gives the same result when it runs twice', () => {
    const once = transformPastedHTML('<p style="width:10px;color:red;text-align:right">x</p>');
    expect(transformPastedHTML(once)).toBe(once);
  });
});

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

describe('cleanGoogleDocsHtml', () => {
  const docs = (inner: string) =>
    `<b style="font-weight:normal" id="docs-internal-guid-9f2a">${inner}</b>`;

  it('detects a Docs paste', () => {
    expect(isGoogleDocsHtml(docs('<p>x</p>'))).toBe(true);
    expect(isGoogleDocsHtml('<p>ordinary</p>')).toBe(false);
  });

  it('unwraps the fake bold wrapper instead of leaving a bare <b>', () => {
    const out = cleanGoogleDocsHtml(docs('<p>plain text</p>'));

    expect(out).toBe('<p>plain text</p>');
    expect(out).not.toContain('<b');
  });

  it('turns inline formatting into real tags before styles are dropped', () => {
    const out = cleanGoogleDocsHtml(
      docs(
        '<span style="font-weight:700">bold</span>' +
          '<span style="font-style:italic">italic</span>' +
          '<span style="text-decoration:underline">under</span>' +
          '<span style="text-decoration:line-through">struck</span>',
      ),
    );

    expect(out).toContain('<strong>bold</strong>');
    expect(out).toContain('<em>italic</em>');
    expect(out).toContain('<u>under</u>');
    expect(out).toContain('<s>struck</s>');
  });

  it('drops the fonts and the guid but keeps alignment', () => {
    const out = cleanGoogleDocsHtml(
      docs('<p style="text-align:center;line-height:1.38"><span style="font-size:11pt;font-family:Arial">x</span></p>'),
    );

    expect(out).toContain('text-align:center');
    expect(out).not.toMatch(/font-size|font-family|line-height/);
    expect(out).not.toContain('docs-internal-guid');
  });

  it('routes through transformPastedHTML', () => {
    const out = transformPastedHTML(
      docs('<span style="font-weight:700;color:#000000;font-family:Arial">x</span>'),
    );

    expect(out).toContain('<strong>x</strong>');
    expect(out).not.toMatch(/color|font-family|<b[\s>]/);
  });
});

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

describe('Word lists', () => {
  it('rebuilds a numbered list instead of freezing the numbers into the text', () => {
    const out = cleanWordHtml(word(item('First', '1.') + item('Second', '2.')));

    expect(out).toBe('<ol><li>First</li><li>Second</li></ol>');
    // The regression this exists for: literal markers surviving as text.
    expect(out).not.toMatch(/1\.|2\.|mso-/);
  });

  it('rebuilds a bulleted list — "o" is a Courier bullet, not an ordinal', () => {
    expect(cleanWordHtml(word(item('A', '·') + item('B', 'o')))).toBe(
      '<ul><li>A</li><li>B</li></ul>',
    );
  });

  it('keeps the starting number when a list does not start at 1', () => {
    const out = cleanWordHtml(word(item('Third', '3.') + item('Fourth', '4.')));
    expect(out).toBe('<ol start="3"><li>Third</li><li>Fourth</li></ol>');
  });

  it('reads the sequence from the whole run, so "i." is roman not alpha', () => {
    const out = cleanWordHtml(word(item('One', 'i.') + item('Two', 'ii.')));
    expect(out).toBe('<ol type="i"><li>One</li><li>Two</li></ol>');
  });

  it('treats a lone lettered marker as alpha', () => {
    const out = cleanWordHtml(word(item('A', 'a.') + item('B', 'b.')));
    expect(out).toBe('<ol type="a"><li>A</li><li>B</li></ol>');
  });

  it('nests deeper levels inside the item above them', () => {
    const out = cleanWordHtml(
      word(
        item('Top', '1.') +
          item('Under', 'a.', { level: 2 }) +
          item('Back', '2.'),
      ),
    );

    expect(out).toBe(
      '<ol><li>Top<ol type="a"><li>Under</li></ol></li><li>Back</li></ol>',
    );
  });

  it('starts a new list when Word starts a new list id', () => {
    const out = cleanWordHtml(
      word(item('A', '1.') + item('B', '1.', { list: 'l1' })),
    );
    expect(out).toBe('<ol><li>A</li></ol><ol><li>B</li></ol>');
  });

  it('leaves ordinary paragraphs between lists alone', () => {
    const out = cleanWordHtml(
      word(item('A', '1.') + '<p>gap</p>' + item('B', '1.')),
    );
    expect(out).toBe('<ol><li>A</li></ol><p>gap</p><ol><li>B</li></ol>');
  });

  it('detects a list-only fragment with no xmlns header', () => {
    expect(isWordHtml(item('A', '1.'))).toBe(true);
    expect(transformPastedHTML(item('A', '1.'))).toBe('<ol><li>A</li></ol>');
  });
});

describe('source whitespace', () => {
  // slab/quill#1979 — Word pretty-prints its clipboard HTML, so a sentence that
  // only *wraps* in the document window arrives with newlines in the text node.
  // Invisible in a normal editor; real line breaks under `white-space: pre-wrap`.
  it('collapses the newlines Word puts inside a wrapped sentence', () => {
    const out = cleanWordHtml(
      word('<p>One long sentence that\n  wraps in Word but has\n  no breaks.</p>'),
    );
    expect(out).toBe('<p>One long sentence that wraps in Word but has no breaks.</p>');
  });

  it('keeps &nbsp; runs, which Word uses for real spacing', () => {
    const out = cleanWordHtml(word('<p>A&nbsp;&nbsp;&nbsp;B</p>'));
    expect(out).toBe('<p>A&nbsp;&nbsp;&nbsp;B</p>');
  });

  it('leaves whitespace inside <pre> alone', () => {
    const out = cleanWordHtml(word('<pre>line one\n    indented</pre>'));
    expect(out).toBe('<pre>line one\n    indented</pre>');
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

describe('Word lists outside <body>', () => {
  it('rebuilds a list inside a table cell', () => {
    const out = cleanWordHtml(
      word(`<table><tr><td>${item('A', '1.')}${item('B', '2.')}</td></tr></table>`),
    );
    expect(out).toContain('<td><ol><li>A</li><li>B</li></ol></td>');
  });

  it("rebuilds a list inside Outlook's WordSection1 wrapper", () => {
    const out = cleanWordHtml(
      word(`<div class=WordSection1>${item('A', '1.')}${item('B', '2.')}</div>`),
    );
    expect(out).toBe('<div><ol><li>A</li><li>B</li></ol></div>');
  });

  it('keeps the start of a lettered or roman list', () => {
    expect(cleanWordHtml(word(item('C', 'c.') + item('D', 'd.')))).toBe(
      '<ol type="a" start="3"><li>C</li><li>D</li></ol>',
    );
    expect(cleanWordHtml(word(item('Four', 'iv.') + item('Five', 'v.')))).toBe(
      '<ol type="i" start="4"><li>Four</li><li>Five</li></ol>',
    );
  });

  it('treats legal numbering as ordered, not as bullets', () => {
    expect(cleanWordHtml(word(item('A', '1.1.') + item('B', '1.2.')))).toBe(
      '<ol><li>A</li><li>B</li></ol>',
    );
  });
});

describe('Word notes, comments, hidden text', () => {
  it('keeps a footnote reference as a superscript link', () => {
    const html = word(
      `<p>Text<a href="#_ftn1" name="_ftnref1"><span class=MsoFootnoteReference>` +
        `<span style='mso-special-character:footnote'><![if !supportFootnotes]>` +
        `<span class=MsoFootnoteReference>[1]</span><![endif]></span></span></a> more</p>`,
    );
    expect(cleanWordHtml(html)).toBe(
      '<p>Text<a href="#_ftn1" name="_ftnref1"><sup>[1]</sup></a> more</p>',
    );
  });

  it('drops the review comments and their anchors', () => {
    const html = word(
      `<p>Claim<a style='mso-comment-reference:A_1' href="#_msocom_1" name="_msoanchor_1">` +
        `<span class=MsoCommentReference>[A1]</span></a> text</p>` +
        `<div style='mso-element:comment-list'><div style='mso-element:comment'>` +
        `<p class=MsoCommentText>Reviewer note</p></div></div>`,
    );
    expect(cleanWordHtml(html)).toBe('<p>Claim text</p>');
  });

  it('drops hidden text and tracked deletions, keeps tracked insertions', () => {
    const html = word(
      `<p>Keep <span style='display:none;mso-hide:all'>secret</span>` +
        `<span class=msoDel><del cite="mailto:a" datetime="2026-01-01T00:00">old</del></span>` +
        `<span class=msoIns><ins cite="mailto:a" datetime="2026-01-01T00:00">new</ins></span></p>`,
    );
    expect(cleanWordHtml(html)).toBe('<p>Keep new</p>');
  });
});

describe('Word leftovers', () => {
  it('removes empty bookmarks, bare spans and Word classes, keeps real links', () => {
    const html = word(
      `<p><a name="_Toc1"></a><a name="_Hlk2"></a><span lang=EN-US>Heading</span> ` +
        `<span class=SpellE>wordpaste</span> <a href="https://x.y">link</a></p>`,
    );
    expect(cleanWordHtml(html)).toBe(
      '<p><span lang="EN-US">Heading</span> wordpaste <a href="https://x.y">link</a></p>',
    );
  });

  it('strips the background shorthand along with colour', () => {
    expect(
      transformPastedHTML('<p style="background: yellow; text-align: center">x</p>'),
    ).toBe('<p style="text-align: center">x</p>');
  });
});

describe('Google Docs superscript and subscript', () => {
  it('turns vertical-align into real tags before the style is dropped', () => {
    const html =
      `<b id="docs-internal-guid-1" style="font-weight:normal">` +
      `<span style="vertical-align:super;font-size:0.6em">2</span>` +
      `<span style="vertical-align:sub">i</span></b>`;
    expect(cleanGoogleDocsHtml(html)).toBe(
      '<span><sup>2</sup></span><span><sub>i</sub></span>',
    );
  });
});
