import { describe, expect, it } from 'vitest';
import {
  collectImageSources,
  createImageAssetPath,
  createSvgAssetPath,
  extractInlineSvgAssets,
  inferImageExtension,
  rewriteImageSources
} from '../src/images';

describe('images', () => {
  it('collects absolute image URLs from html fragments', () => {
    const html = `
      <p><img src="/resource/a.png"></p>
      <p><img src="https://static.example.com/b.webp?x=1"></p>
      <p><img src="data:image/png;base64,abc"></p>
    `;

    expect(collectImageSources(html, 'https://time.geekbang.org/column/article/1')).toEqual([
      {
        originalSrc: '/resource/a.png',
        remoteUrl: 'https://time.geekbang.org/resource/a.png'
      },
      {
        originalSrc: 'https://static.example.com/b.webp?x=1',
        remoteUrl: 'https://static.example.com/b.webp?x=1'
      }
    ]);
  });

  it('rewrites downloaded image links and keeps failed links unchanged', () => {
    const localPaths = new Map<string, string>([
      ['https://time.geekbang.org/resource/a.png', 'assets/a.png']
    ]);
    const html = '<img src="/resource/a.png" srcset="/resource/a@2x.png 2x"><img src="/resource/b.png">';
    const rewritten = rewriteImageSources(html, 'https://time.geekbang.org/column/article/1', localPaths);

    expect(rewritten).toContain('src="assets/a.png"');
    expect(rewritten).not.toContain('srcset=');
    expect(rewritten).toContain('src="/resource/b.png"');
  });

  it('removes Geekbang head images from downloads and markdown html', () => {
    const html = `
      <div class="Index_headImg_abcd"><img src="/resource/head.png"></div>
      <p>正文图片 <img class="Index_headImg_efgh" src="/resource/inline-head.png"></p>
      <p><img src="/resource/content.png"></p>
    `;
    const baseUrl = 'https://time.geekbang.org/column/article/1';
    const sources = collectImageSources(html, baseUrl);
    const rewritten = rewriteImageSources(
      html,
      baseUrl,
      new Map([['https://time.geekbang.org/resource/content.png', 'assets/content.png']])
    );

    expect(sources).toEqual([
      {
        originalSrc: '/resource/content.png',
        remoteUrl: 'https://time.geekbang.org/resource/content.png'
      }
    ]);
    expect(rewritten).not.toContain('head.png');
    expect(rewritten).not.toContain('inline-head.png');
    expect(rewritten).toContain('src="assets/content.png"');
  });

  it('infers image extensions from content-type before URL', () => {
    expect(inferImageExtension('https://example.com/a', 'image/png')).toBe('png');
    expect(inferImageExtension('https://example.com/a.jpeg')).toBe('jpg');
    expect(inferImageExtension('https://example.com/a.unknown')).toBe('jpg');
  });

  it('uses stable markdown-safe asset paths without title characters', () => {
    expect(createImageAssetPath(1, 2, 'A B(测试)#1', 'https://example.com/a.png')).toBe('assets/001-002.png');
  });

  it('exports inline svg as local assets and replaces svg with image tags', () => {
    const html = `
      <div class="MindMap_mindmap-box_1yZTE">
        <svg class="markmap">
          <style>.markmap-node&gt;circle{cursor:pointer}</style>
          <title>思维导图</title>
          <g><text>Linux</text></g>
        </svg>
        <div class="MindMap_mindmap-box-btn_331ij">button</div>
      </div>
    `;
    const result = extractInlineSvgAssets(html, 2, '文章标题');

    expect(result.assets).toHaveLength(1);
    expect(result.assets[0]?.localPath).toBe('assets/002-svg-001.svg');
    expect(result.assets[0]?.content).toContain('<svg');
    expect(result.assets[0]?.content).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(result.assets[0]?.content).toContain('width="1200"');
    expect(result.assets[0]?.content).toContain('height="800"');
    expect(result.html).toContain('<img src="assets/002-svg-001.svg" alt="文章标题 SVG 1">');
    expect(result.html).not.toContain('<svg');
    expect(result.html).not.toContain('MindMap_mindmap-box-btn');
  });

  it('uses stable svg asset paths', () => {
    expect(createSvgAssetPath(12, 3)).toBe('assets/012-svg-003.svg');
  });
});
