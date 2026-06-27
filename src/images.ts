import type { FailedImage, StoredArticle } from './types';
import { paddedIndex } from './utils';

export interface DownloadedImage {
  blob: Blob;
  contentType?: string;
}

export interface ImageSource {
  originalSrc: string;
  remoteUrl: string;
}

export interface InlineSvgAsset {
  localPath: string;
  content: string;
}

const IMAGE_ACCEPT = 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';
const IGNORED_ELEMENT_CLASS_PREFIXES = ['Index_headImg_', 'MindMap_mindmap-box-btn_'];
const DEFAULT_INLINE_SVG_WIDTH = '1200';
const DEFAULT_INLINE_SVG_HEIGHT = '800';

export function collectImageSources(html: string, baseUrl: string): ImageSource[] {
  const document = parseHtml(html);
  removeIgnoredElements(document);
  const seen = new Set<string>();
  const sources: ImageSource[] = [];

  for (const image of Array.from(document.querySelectorAll('img'))) {
    const originalSrc = image.getAttribute('src') ?? image.getAttribute('data-src') ?? '';
    const remoteUrl = normalizeImageUrl(originalSrc, baseUrl);

    if (!remoteUrl || seen.has(remoteUrl)) {
      continue;
    }

    seen.add(remoteUrl);
    sources.push({ originalSrc, remoteUrl });
  }

  return sources;
}

export function rewriteImageSources(
  html: string,
  baseUrl: string,
  localPathByRemoteUrl: Map<string, string>
): string {
  const document = parseHtml(html);
  removeIgnoredElements(document);

  for (const image of Array.from(document.querySelectorAll('img'))) {
    const originalSrc = image.getAttribute('src') ?? image.getAttribute('data-src') ?? '';
    const remoteUrl = normalizeImageUrl(originalSrc, baseUrl);
    const localPath = remoteUrl ? localPathByRemoteUrl.get(remoteUrl) : undefined;

    if (localPath) {
      image.setAttribute('src', localPath);
      image.removeAttribute('srcset');
      image.removeAttribute('data-src');
      image.removeAttribute('title');
    }
  }

  return document.body.innerHTML;
}

export function extractInlineSvgAssets(
  html: string,
  articleIndex: number,
  articleTitle: string
): { html: string; assets: InlineSvgAsset[] } {
  const document = parseHtml(html);
  removeIgnoredElements(document);
  const assets: InlineSvgAsset[] = [];
  const serializer = new XMLSerializer();

  for (const [offset, svg] of Array.from(document.querySelectorAll('svg')).entries()) {
    const localPath = createSvgAssetPath(articleIndex, offset + 1);
    const svgForExport = prepareStandaloneSvg(svg);
    const content = `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(svgForExport)}\n`;
    const replacement = document.createElement('img');
    replacement.setAttribute('src', localPath);
    replacement.setAttribute('alt', svg.querySelector('title')?.textContent?.trim() || `${articleTitle} SVG ${offset + 1}`);

    svg.replaceWith(replacement);
    assets.push({
      localPath,
      content
    });
  }

  return {
    html: document.body.innerHTML,
    assets
  };
}

export function createImageAssetPath(
  articleIndex: number,
  imageIndex: number,
  _articleTitle: string,
  remoteUrl: string,
  contentType?: string
): string {
  const extension = inferImageExtension(remoteUrl, contentType);
  return `assets/${paddedIndex(articleIndex)}-${paddedIndex(imageIndex)}.${extension}`;
}

export function createSvgAssetPath(articleIndex: number, svgIndex: number): string {
  return `assets/${paddedIndex(articleIndex)}-svg-${paddedIndex(svgIndex)}.svg`;
}

export async function downloadImage(remoteUrl: string): Promise<DownloadedImage> {
  if (typeof GM_xmlhttpRequest === 'function') {
    return downloadImageByGm(remoteUrl);
  }

  const response = await window.fetch(remoteUrl, {
    credentials: 'include',
    headers: {
      Accept: IMAGE_ACCEPT
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return {
    blob: await response.blob(),
    contentType: response.headers.get('content-type') ?? undefined
  };
}

export function inferImageExtension(remoteUrl: string, contentType?: string): string {
  const normalizedContentType = contentType?.split(';')[0]?.trim().toLowerCase();
  const byContentType: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp',
    'image/avif': 'avif'
  };

  if (normalizedContentType && byContentType[normalizedContentType]) {
    return byContentType[normalizedContentType];
  }

  try {
    const pathname = new URL(remoteUrl).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    const extension = match?.[1]?.toLowerCase();
    if (extension && /^(jpe?g|png|gif|webp|svg|bmp|avif)$/.test(extension)) {
      return extension === 'jpeg' ? 'jpg' : extension;
    }
  } catch {
    // Use default below.
  }

  return 'jpg';
}

export function createFailedImage(article: StoredArticle, remoteUrl: string, reason: string): FailedImage {
  return {
    articleId: article.id,
    articleTitle: article.title,
    remoteUrl,
    reason
  };
}

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
}

function removeIgnoredElements(document: Document): void {
  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    if (hasIgnoredElementClass(element)) {
      element.remove();
    }
  }
}

function hasIgnoredElementClass(element: Element): boolean {
  return Array.from(element.classList).some((className) =>
    IGNORED_ELEMENT_CLASS_PREFIXES.some((prefix) => className.startsWith(prefix))
  );
}

function prepareStandaloneSvg(svg: SVGElement): SVGElement {
  const clone = svg.cloneNode(true) as SVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('overflow', clone.getAttribute('overflow') ?? 'visible');

  if (clone.querySelector('[xlink\\:href], [href]')) {
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  }

  if (!clone.getAttribute('width') && !clone.getAttribute('viewBox')) {
    clone.setAttribute('width', DEFAULT_INLINE_SVG_WIDTH);
  }

  if (!clone.getAttribute('height') && !clone.getAttribute('viewBox')) {
    clone.setAttribute('height', DEFAULT_INLINE_SVG_HEIGHT);
  }

  return clone;
}

function normalizeImageUrl(src: string, baseUrl: string): string | null {
  const trimmed = src.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return null;
  }

  try {
    const url = new URL(trimmed, baseUrl);
    return /^https?:$/.test(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function downloadImageByGm(remoteUrl: string): Promise<DownloadedImage> {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method: 'GET',
      url: remoteUrl,
      responseType: 'blob',
      timeout: 45_000,
      headers: {
        Accept: IMAGE_ACCEPT
      },
      onload: (response) => {
        if (response.status < 200 || response.status >= 300) {
          reject(new Error(`HTTP ${response.status}`));
          return;
        }

        const blob = response.response;
        if (!(blob instanceof Blob)) {
          reject(new Error('图片响应不是 Blob'));
          return;
        }

        resolve({
          blob,
          contentType: parseResponseHeader(response.responseHeaders, 'content-type') ?? blob.type
        });
      },
      ontimeout: () => reject(new Error('下载超时')),
      onerror: () => reject(new Error('下载失败'))
    });
  });
}

function parseResponseHeader(headers: string, name: string): string | undefined {
  const normalizedName = name.toLowerCase();
  const line = headers
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.toLowerCase().startsWith(`${normalizedName}:`));

  return line?.slice(line.indexOf(':') + 1).trim();
}
