/** Small DOM helpers. They need `DOMParser` and no other global, so they run on a server too. */

// `Node.TEXT_NODE` by value: the `Node` global is missing where only `DOMParser` is supplied.
export const TEXT_NODE = 3;

export function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

/** Remove an element but keep what is inside it. */
export function unwrap(el: Element): void {
  el.replaceWith(...Array.from(el.childNodes));
}
