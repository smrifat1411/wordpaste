import { describe, it, expect } from 'vitest';

import { transformPastedHTML } from '../../src/index.js';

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

  it('keeps white-space, which holds the indentation of copied code', () => {
    const code = '<div style="white-space: pre"><span>    return 1</span></div>';
    expect(transformPastedHTML(code)).toBe(code);
  });

  it('is cleaned the same way when it has an equation', () => {
    expect(
      transformPastedHTML('<p><del>old</del> <b style="font-weight: 700">B</b> <math><mi>x</mi></math></p>'),
    ).toBe(
      '<p><del>old</del> <b style="font-weight: 700">B</b> <span data-type="inline-math" data-latex="x">x</span></p>',
    );
  });
});
