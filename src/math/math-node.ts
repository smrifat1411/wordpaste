/** Escape a LaTeX string for use as element text. */
function escapeLatexText(latex: string): string {
  return latex
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Escape a LaTeX string for use inside a `data-latex="…"` attribute. */
function escapeLatexAttr(latex: string): string {
  return escapeLatexText(latex).replace(/"/g, '&quot;');
}

/**
 * One equation as the inline node of @tiptap/extension-mathematics. The LaTeX is
 * repeated as text so it stays readable when nothing renders it.
 */
export function mathNodeHtml(latex: string): string {
  return `<span data-type="inline-math" data-latex="${escapeLatexAttr(latex)}">${escapeLatexText(latex)}</span>`;
}
