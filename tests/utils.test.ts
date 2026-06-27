import { describe, expect, it } from 'vitest';
import {
  articleMarkdownFilename,
  markdownLinkLabel,
  markdownLinkTarget,
  parseArticleId,
  safeFileBaseName
} from '../src/utils';

describe('utils', () => {
  it('parses Geekbang article ids from URLs', () => {
    expect(parseArticleId('https://time.geekbang.org/column/article/123456')).toBe(123456);
    expect(parseArticleId('https://time.geekbang.org/column/article/123456?screen=full')).toBe(123456);
    expect(parseArticleId('/column/article/987')).toBe(987);
    expect(parseArticleId('https://time.geekbang.org/column/intro/123')).toBeNull();
  });

  it('sanitizes filenames and keeps markdown order prefixes', () => {
    expect(safeFileBaseName('第 1 讲: a/b?c', 'fallback')).toBe('第-1-讲-abc');
    expect(safeFileBaseName('   ', 'fallback')).toBe('fallback');
    expect(articleMarkdownFilename(3, 120, '标题')).toBe('003-标题.md');
    expect(articleMarkdownFilename(1001, 1200, '标题')).toBe('1001-标题.md');
    expect(articleMarkdownFilename(1, 100, 'A/B (测试) #1')).toBe('001-AB-测试-1.md');
  });

  it('encodes markdown link targets path segment by path segment', () => {
    expect(markdownLinkTarget('./001-A B(测试)#1.md')).toBe('./001-A%20B%28%E6%B5%8B%E8%AF%95%29%231.md');
    expect(markdownLinkTarget("./001-what's next!.md")).toBe('./001-what%27s%20next%21.md');
    expect(markdownLinkTarget('assets/001-001.png')).toBe('assets/001-001.png');
  });

  it('escapes markdown link labels', () => {
    expect(markdownLinkLabel('1. A [B] \\ C')).toBe('1. A \\[B\\] \\\\ C');
  });
});
