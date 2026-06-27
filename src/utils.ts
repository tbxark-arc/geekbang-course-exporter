import sanitizeFilename from 'sanitize-filename';
import { ARTICLE_BASE_URL } from './config';
import type { ArticleId, ArticleNeighbor } from './types';

export function normalizeArticleId(value: unknown): ArticleId | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }

  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }

  return null;
}

export function parseArticleId(input: string): ArticleId | null {
  try {
    const url = new URL(input, ARTICLE_BASE_URL);
    const match = url.pathname.match(/\/column\/article\/(\d+)/);
    return match ? normalizeArticleId(match[1]) : null;
  } catch {
    const match = input.match(/\/column\/article\/(\d+)/);
    return match ? normalizeArticleId(match[1]) : null;
  }
}

export function getNeighborId(neighbor: ArticleNeighbor | null | undefined): ArticleId | null {
  return normalizeArticleId(neighbor?.id);
}

export function articleUrl(id: ArticleId): string {
  return `${ARTICLE_BASE_URL}${id}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function safeFileBaseName(input: string | undefined, fallback: string): string {
  const cleaned = sanitizeFilename(input ?? '')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .trim();

  const usable = cleaned.length > 0 ? cleaned : fallback;
  return usable.slice(0, 120);
}

export function paddedIndex(index: number, total = 999): string {
  const width = Math.max(3, String(total).length);
  return String(index).padStart(width, '0');
}

export function articleMarkdownFilename(index: number, total: number, title: string): string {
  return `${paddedIndex(index, total)}-${safeFileBaseName(title, `article-${index}`)}.md`;
}

export function markdownLinkTarget(path: string): string {
  return path
    .split('/')
    .map((segment) => {
      if (segment === '' || segment === '.' || segment === '..') {
        return segment;
      }

      return encodeURIComponent(segment).replace(/[!'()*]/g, (char) =>
        `%${char.charCodeAt(0).toString(16).toUpperCase()}`
      );
    })
    .join('/');
}

export function markdownLinkLabel(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .trim();
}

export function formatLocalTimestamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('') + '-' + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join('');
}

export function uniquePush<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values : [...values, value];
}

export function toErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return '未知错误';
}
