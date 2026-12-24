/**
 * Word does not paste a list as a list. Each item is a `<p>` with
 * `mso-list: l0 level1 lfo1` in its style, and the bullet or number is plain text
 * in a `mso-list:Ignore` span. That marker is the only record of how the list was
 * numbered, so it is read here before it is thrown away.
 */

import { TEXT_NODE } from '../dom.js';

const MSO_LIST = /mso-list\s*:\s*(l\d+)\s+level(\d+)/i;

type ListRunItem = { el: Element; level: number; marker: string };

type ListShape = { ordered: boolean; type?: string; start?: number };

/** The `mso-list:Ignore` span holding the literal bullet or number. */
function markerSpans(el: Element): Element[] {
  return Array.from(el.querySelectorAll('span[style*="mso-list"]')).filter((s) =>
    /ignore/i.test(s.getAttribute('style') ?? ''),
  );
}

function readListItem(el: Element): ListRunItem & { listId: string } | null {
  const found = MSO_LIST.exec(el.getAttribute('style') ?? '');
  // A numbered heading stays a heading.
  if (!found || /^H[1-6]$/.test(el.tagName)) return null;
  return {
    el,
    listId: found[1]!.toLowerCase(),
    level: Math.min(Number(found[2]), 9), // Word has nine
    marker: markerSpans(el)[0]?.textContent ?? '',
  };
}

/** "1." / "a)" / "IV." → ordered. Word's bullets (·, o, §, ) carry no
 *  trailing punctuation — 'o' is a Courier bullet, not the letter. */
function parseMarker(marker: string): { ordered: boolean; body?: string } {
  const m = marker.replace(/[\s ]+/g, '');
  // Legal numbering ("1.1.", "2.3.1"): ordered, and the last segment is the
  // counter at this level — the levels above it are already in `mso-list`.
  const legal = /^(\d+\.)+(\d+)\.?$/.exec(m);
  if (legal) return { ordered: true, body: legal[2]! };
  if (!/^[([]?[0-9A-Za-z]+[.)\]]$/.test(m)) return { ordered: false };
  return { ordered: true, body: m.replace(/^[([]/, '').replace(/[.)\]]$/, '') };
}

/** "a" → 1, "c" → 3, "aa" → 27: Word continues past z with doubled letters. */
function alphaIndex(body: string): number {
  const b = body.toLowerCase();
  return (b.length - 1) * 26 + (b.charCodeAt(0) - 96);
}

function romanValue(body: string): number {
  const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  const b = body.toLowerCase();
  let total = 0;
  for (let k = 0; k < b.length; k++) {
    const cur = v[b[k]!]!;
    const next = v[b[k + 1]!] ?? 0;
    total += cur < next ? -cur : cur;
  }
  return total;
}

/**
 * Decide the shape from every marker at this level, not just the first — "i."
 * alone is ambiguous between roman and alpha, but "i., ii., iii." is not.
 */
function readListShape(markers: string[]): ListShape {
  const parsed = markers.map(parseMarker);
  if (!parsed.some((p) => p.ordered)) return { ordered: false };

  const bodies = parsed.filter((p) => p.ordered).map((p) => p.body!);
  const every = (re: RegExp) => bodies.every((b) => re.test(b));
  const multi = bodies.some((b) => b.length > 1);

  const from = (n: number) => (n > 1 ? n : undefined);
  if (every(/^\d+$/)) return { ordered: true, start: from(Number(bodies[0])) };
  if (every(/^[ivxlcdm]+$/) && multi)
    return { ordered: true, type: 'i', start: from(romanValue(bodies[0]!)) };
  if (every(/^[IVXLCDM]+$/) && multi)
    return { ordered: true, type: 'I', start: from(romanValue(bodies[0]!)) };
  if (every(/^[a-z]+$/))
    return { ordered: true, type: 'a', start: from(alphaIndex(bodies[0]!)) };
  if (every(/^[A-Z]+$/))
    return { ordered: true, type: 'A', start: from(alphaIndex(bodies[0]!)) };
  return { ordered: true };
}

function makeList(doc: Document, shape: ListShape): Element {
  const list = doc.createElement(shape.ordered ? 'ol' : 'ul');
  if (shape.type) list.setAttribute('type', shape.type);
  if (shape.start) list.setAttribute('start', String(shape.start));
  return list;
}

/** Word pads after the marker; once the marker span goes the padding is litter. */
function trimLeading(li: Element): void {
  while (
    li.firstChild &&
    li.firstChild.nodeType === TEXT_NODE &&
    !(li.firstChild.textContent ?? '').replace(/[\s ]+/g, '')
  ) {
    li.firstChild.remove();
  }
}

function buildList(doc: Document, run: ListRunItem[]): Element {
  const base = run[0]!.level;
  // The markers of one list: from its first item to where the level drops below it.
  const shapeAt = (level: number, from: number) => {
    const end = run.findIndex((r, i) => i > from && r.level < level);
    const items = run.slice(from, end < 0 ? undefined : end);
    return readListShape(items.filter((r) => r.level === level).map((r) => r.marker));
  };

  const root = makeList(doc, shapeAt(base, 0));
  // stack[n] is the list holding items at depth n.
  const stack: Element[] = [root];

  for (const [index, { el, level }] of run.entries()) {
    const depth = Math.max(0, level - base);

    // Deeper than anything open — nest new lists inside the current last item.
    while (stack.length <= depth) {
      const parent = stack[stack.length - 1]!;
      const host =
        parent.lastElementChild ?? parent.appendChild(doc.createElement('li'));
      const nested = makeList(doc, shapeAt(base + stack.length, index));
      host.appendChild(nested);
      stack.push(nested);
    }
    stack.length = depth + 1;

    markerSpans(el).forEach((s) => s.remove());

    const li = doc.createElement('li');
    while (el.firstChild) li.appendChild(el.firstChild);
    trimLeading(li);
    stack[depth]!.appendChild(li);
  }

  return root;
}

/**
 * Replace every run of consecutive Word list paragraphs with a real list.
 * Scans every block container, not just <body>: Outlook wraps the message in
 * <div class=WordSection1>, and a list inside a table cell is a child of the
 * <td>. Either way the items are never direct children of <body>.
 */
export function rebuildWordLists(doc: Document): void {
  const containers = [
    doc.body,
    ...Array.from(doc.body.querySelectorAll('div, td, th, blockquote')),
  ];
  containers.forEach((c) => rebuildListsIn(doc, c));
}

function rebuildListsIn(doc: Document, container: Element): void {
  const blocks = Array.from(container.children);
  let i = 0;

  while (i < blocks.length) {
    const first = readListItem(blocks[i]!);
    if (!first) {
      i++;
      continue;
    }

    // A run ends at the first non-item, or when Word starts a different list.
    const run: ListRunItem[] = [];
    let j = i;
    for (; j < blocks.length; j++) {
      const item = readListItem(blocks[j]!);
      if (!item || item.listId !== first.listId) break;
      run.push(item);
    }

    const list = buildList(doc, run);
    run[0]!.el.replaceWith(list);
    run.slice(1).forEach((r) => r.el.remove());
    i = j;
  }
}
