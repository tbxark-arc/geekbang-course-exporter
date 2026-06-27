import { describe, expect, it } from 'vitest';
import {
  createReadmeMarkdown,
  extractTitle,
  markdownLinkDestination
} from '../scripts/repair-readme.mjs';

describe('repair-readme script helpers', () => {
  it('extracts the first heading as the article title', () => {
    expect(extractTitle('> meta\n\n# 文章 [标题]\n\n正文', '001-fallback.md')).toBe('文章 [标题]');
    expect(extractTitle('正文', '001-fallback-title.md')).toBe('fallback-title');
  });

  it('creates robust markdown destinations for special filenames', () => {
    expect(markdownLinkDestination('./001-A B(测试)#1?.md')).toBe(
      '<./001-A%20B%28%E6%B5%8B%E8%AF%95%29%231%3F.md>'
    );
  });

  it('creates README links with escaped labels and encoded targets', () => {
    const markdown = createReadmeMarkdown({
      articleCount: 1,
      generatedAt: '20260627-120000',
      articles: [
        {
          relativePath: '001-A B(测试)#1?.md',
          title: 'A [B]'
        }
      ]
    });

    expect(markdown).toContain('- [1. A \\[B\\]](<./001-A%20B%28%E6%B5%8B%E8%AF%95%29%231%3F.md>)');
  });
});
