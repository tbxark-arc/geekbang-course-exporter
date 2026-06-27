import TurndownService from 'turndown';
import type { StoredArticle } from './types';

export function htmlToMarkdown(html: string): string {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*'
  });

  turndown.remove(['script', 'style', 'noscript']);

  return turndown.turndown(html).replace(/\n{3,}/g, '\n\n').trim();
}

export function articleToMarkdown(article: StoredArticle, html: string, exportedAt: string): string {
  const metadata = [
    `# ${article.title}`,
    '',
    `> 文章 ID: ${article.id}`,
    `> 原始链接: ${article.url}`,
    `> 导出时间: ${exportedAt}`
  ];

  if (article.authorName) {
    metadata.push(`> 作者: ${article.authorName}`);
  }

  if (article.summary) {
    metadata.push('', `> ${article.summary}`);
  }

  const body = htmlToMarkdown(html);
  return `${metadata.join('\n')}\n\n${body}\n`;
}
