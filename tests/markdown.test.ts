import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from '../src/markdown';

describe('markdown', () => {
  it('converts headings, links and code blocks', () => {
    const markdown = htmlToMarkdown(`
      <h2>小节标题</h2>
      <p>阅读 <a href="https://example.com">链接</a></p>
      <pre><code>const answer = 42;</code></pre>
    `);

    expect(markdown).toContain('## 小节标题');
    expect(markdown).toContain('[链接](https://example.com)');
    expect(markdown).toContain('```');
    expect(markdown).toContain('const answer = 42;');
  });
});
