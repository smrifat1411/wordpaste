import { describe, it, expect } from 'vitest';

import { transformPastedHTML } from '../../src/index.js';
import { cleanWordHtml, isWordHtml } from '../../src/sources/word.js';

// LaTeX appears twice: in `data-latex`, and as text so it degrades readably.
const inlineMath = (latex: string, text = latex) =>
  `<span data-type="inline-math" data-latex="${latex}">${text}</span>`;

const word = (body: string) =>
  `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>${body}</body></html>`;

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

  it('does not match an article that writes about mso-list', () => {
    expect(isWordHtml('<p>The mso-list style</p>')).toBe(false);
    expect(isWordHtml("<p style='mso-list:l0 level1 lfo1'>x</p>")).toBe(true);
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
