import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

import { transformPastedHTML } from '../src/index.js';

// Real clipboard dumps, not hand-written markup. Sources in fixtures/NOTICE.
// cwd-relative: under vitest's jsdom environment import.meta.url is not a file URL.
const fixture = (name: string) => readFileSync(`test/fixtures/${name}.html`, 'utf8');

const wordJunk = /mso-|<o:p|xmlns|class="Mso|<!\[if|<\?xml|<v:|<w:/i;

describe('real clipboard dumps', () => {
  it('Word 15 for Mac: three lists come back as real, nested lists', () => {
    const out = transformPastedHTML(fixture('word15-mac-lists'));
    expect(out).not.toMatch(wordJunk);
    expect(out.match(/<li>/g)).toHaveLength(10);
    expect(out).toContain(
      '<ol><li>Outline numbered 1<ol type="a"><li>Outline numbered 1.a</li>',
    );
    expect(out).toContain('<ul><li>Bulleted list 1</li>');
    expect(out).toContain('<p>This is normal text</p>');
  });

  it('Word 2007 for Windows: a table keeps its cells and loses the styling', () => {
    const out = transformPastedHTML(fixture('word12-win-table'));
    expect(out).not.toMatch(wordJunk);
    expect(out.match(/<td/g)).toHaveLength(4);
    expect(out).toContain('<p>Cell 1</p>');
    expect(out).not.toMatch(/ style=| class=/);
  });

  it('Word 2007 through Firefox: the junk goes, the items stay readable', () => {
    // Firefox rewrites style attributes through its CSS parser and drops every
    // mso-* property, so the list markers only survive as HTML comments and
    // there is no mso-list left to rebuild from. Known gap: these stay <p>.
    const out = transformPastedHTML(fixture('word12-win-lists'));
    expect(out).not.toMatch(wordJunk);
    expect(out.match(/<p>/g)).toHaveLength(6);
    expect(out).toContain('Item 1');
    expect(out).toContain('Item 6');
  });

  it('Excel 16 for Mac: formatting hidden in .xlNN classes becomes real tags', () => {
    const out = transformPastedHTML(fixture('excel16-mac-table'));
    expect(out).not.toMatch(wordJunk);
    expect(out).not.toMatch(/class=|xl\d|color|yellow|font-/);
    expect(out).toContain('<td height="21" width="87"><strong>Item</strong></td>');
    expect(out).toContain('<td width="87"><strong>Note</strong></td>');
    expect(out).toContain('<em>Apple</em>');
    expect(out).toContain('<u>Banana</u>');
    expect(out).toContain('<s>discontinued</s>');
    expect(out).toContain('line one<br> line two');
    expect(out).toContain('colspan="4" height="21" style="text-align:center">Merged across');
    expect(out.match(/<td/g)).toHaveLength(17);
  });

  it('Google Docs: nested lists nest, with their numbering style', () => {
    const out = transformPastedHTML(fixture('google-docs-chrome'));
    expect(out).not.toMatch(/docs-internal|aria-level|font-|color|Apple-interchange/);
    expect(out.match(/<ol/g)).toHaveLength(2);
    expect(out.match(/<ul/g)).toHaveLength(2);
    expect(out).toMatch(/Measure the pipe<\/span><\/p><ol type="a"><li/);
    expect(out).toMatch(/Width<\/span><\/p><\/li><\/ol><\/li><li[^>]*><p[^>]*><span>Read the chart/);
    expect(out).toMatch(/<\/p><ul><li[^>]*><p[^>]*><span>Not cm/);
    expect(out).toContain('<a href="https://example.com/notes"><span>the notes</span></a>');
    expect(out).toContain('<u>Underlined</u>');
    expect(out).toContain('style="text-align: center"');
    expect(out).toContain('colspan="2"');
  });

  it('LibreOffice Writer: fonts and colours go; lists, alignment and the table stay', () => {
    const out = transformPastedHTML(fixture('libreoffice-writer'));
    expect(out).not.toMatch(/<font|color|background|border-|margin|<style|<meta/);
    expect(out).toContain('School is closed on Sunday.');
    expect(out).toMatch(/<p style="text-align: center">\s*<b>Notice for parents/);
    expect(out).toMatch(/<ol type="a">\s*<li><p>Name/);
    expect(out).toMatch(/<p style="text-align: right">\s*500/);
    expect(out).toContain('colspan="2"');
  });

  it('LibreOffice Writer: the dead picture goes; it copies no equation to recover', () => {
    const html = fixture('libreoffice-equation');
    expect(html).not.toMatch(/<math/i);
    const out = transformPastedHTML(html);
    expect(out).not.toMatch(/<img|margin/);
    expect(out).toContain('Label the diagram.');
  });

  it('Google Sheets: wrapper, stylesheet and bookkeeping go; formatting and the link stay', () => {
    const out = transformPastedHTML(fixture('google-sheets-table'));
    expect(out).not.toMatch(wordJunk);
    expect(out).not.toMatch(/<style|google-sheets|data-sheets|<div|class=|color|padding:/);
    expect(out).toContain('<td><strong>Item</strong></td>');
    expect(out).toContain('<td><em>Apple</em></td>');
    expect(out).toContain('<td><u>Banana</u></td>');
    expect(out).toContain('<td><s>discontinued</s></td>');
    expect(out).toContain('<td style="text-align:right">3</td>');
    expect(out).toContain('line one<br>line two');
    expect(out).toContain('style="text-align:center" rowspan="1" colspan="4">Merged across');
    expect(out).toContain(
      '<td><a href="https://example.com/" target="_blank">https://example.com</a></td>',
    );
  });

  it('ChatGPT, older layout: equations and code arrive whole', () => {
    const out = transformPastedHTML(fixture('chatgpt-chrome'));
    expect(out.match(/data-latex="[^"]*"/g)).toEqual([
      'data-latex="e^{i\\pi }+1=0"',
      'data-latex="v=\\frac{d}{t}"',
      'data-latex="\\int_{0}^{1}x^{2}\\,dx=\\frac{1}{3}"',
    ]);
    expect(out).not.toMatch(/katex|font-|color/);
    expect(out).toMatch(/<pre[^>]*><code class="whitespace-pre! language-ts">/);
    expect(out).toContain('<table');
  });

  it('ChatGPT: every equation comes back as the LaTeX it was written in', () => {
    const out = transformPastedHTML(fixture('ai-chat/chatgpt-math'));
    expect(out.match(/data-latex=/g)).toHaveLength(26);
    expect(out).toContain('data-latex="y = \\left(\\frac{a^2 - 1}{2}\\right)^2."');
    expect(out).not.toContain('katex');
  });

  it('Claude: equations are rebuilt from MathML, once each', () => {
    const out = transformPastedHTML(fixture('ai-chat/claude-math'));
    expect(out.match(/data-latex=/g)).toHaveLength(4);
    expect(out).toContain('\\frac{n}{p}');
    expect(out).not.toContain('katex');
  });

  it('Claude and Gemini: the language label and buttons around code go', () => {
    const claude = transformPastedHTML(fixture('ai-chat/claude-code'));
    expect(claude.match(/<pre/g)).toHaveLength(2);
    expect(claude).not.toContain('>python<');
    expect(claude).toContain('Output for that example:');

    const gemini = transformPastedHTML(fixture('ai-chat/gemini-response'));
    expect(gemini).not.toMatch(/SQL|code-block/);
    expect(gemini).toContain('SELECT');
    expect(gemini).toContain('<table data-path-to-node');
  });
});
