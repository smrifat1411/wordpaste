import { describe, it, expect } from 'vitest';

import { transformPastedHTML } from '../../src/index.js';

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

  it('keeps words around the code that are not a toolbar', () => {
    for (const html of [
      '<pre><span>npm install <code>foo</code> --save</span></pre>',
      '<div>Run this as root first:<pre><code>ls</code></pre><button>Copy</button></div>',
    ])
      expect(transformPastedHTML(html)).toBe(html);
  });
});
