import {
  collectImageSources,
  createFailedImage,
  createImageAssetPath,
  downloadImage,
  extractInlineSvgAssets,
  rewriteImageSources
} from './images';
import { articleToMarkdown } from './markdown';
import { StoredZipBuilder } from './storedZip';
import type { BuildZipProgress, BuildZipResult, FailedImage, StoredArticle } from './types';
import {
  articleMarkdownFilename,
  formatLocalTimestamp,
  markdownLinkLabel,
  markdownLinkTarget,
  safeFileBaseName,
  toErrorMessage
} from './utils';

export async function buildCourseZip(
  articles: StoredArticle[],
  onProgress: (progress: BuildZipProgress) => void
): Promise<BuildZipResult> {
  const exportedAt = new Date().toLocaleString();
  const timestamp = formatLocalTimestamp();
  const first = articles[0];
  const rootName = safeFileBaseName(
    `geekbang-${first?.productId ?? first?.columnId ?? 'course'}-${timestamp}`,
    `geekbang-course-${timestamp}`
  );
  const zip = new StoredZipBuilder();
  const rootPath = `${rootName}/`;

  const failedImages: FailedImage[] = [];
  const localPathByRemoteUrl = new Map<string, string>();
  const failedRemoteUrls = new Set<string>();
  const total = articles.length;

  await zip.addText(`${rootPath}README.md`, createIndexMarkdown(articles, timestamp));

  for (const [articleOffset, article] of articles.entries()) {
    const articleIndex = articleOffset + 1;
    onProgress({
      message: `正在处理文章 ${articleIndex}/${total}`,
      currentTitle: article.title,
      failedImageCount: failedImages.length
    });

    const imageSources = collectImageSources(article.html, article.url);
    for (const [imageOffset, image] of imageSources.entries()) {
      if (localPathByRemoteUrl.has(image.remoteUrl) || failedRemoteUrls.has(image.remoteUrl)) {
        continue;
      }

      onProgress({
        message: `正在下载图片 ${imageOffset + 1}/${imageSources.length}`,
        currentTitle: article.title,
        failedImageCount: failedImages.length
      });

      try {
        const downloaded = await downloadImage(image.remoteUrl);
        const assetPath = createImageAssetPath(
          articleIndex,
          imageOffset + 1,
          article.title,
          image.remoteUrl,
          downloaded.contentType
        );
        await zip.addBlob(`${rootPath}${assetPath}`, downloaded.blob, (writeProgress) => {
          onProgress({
            message: `正在写入图片 ${imageOffset + 1}/${imageSources.length} ${formatBytes(writeProgress.loaded)}/${formatBytes(writeProgress.total)}`,
            currentTitle: article.title,
            failedImageCount: failedImages.length
          });
        });
        localPathByRemoteUrl.set(image.remoteUrl, assetPath);
      } catch (error) {
        failedRemoteUrls.add(image.remoteUrl);
        failedImages.push(createFailedImage(article, image.remoteUrl, toErrorMessage(error)));
      }
    }

    const htmlWithLocalImages = rewriteImageSources(article.html, article.url, localPathByRemoteUrl);
    const { html: htmlWithLocalAssets, assets: inlineSvgAssets } = extractInlineSvgAssets(
      htmlWithLocalImages,
      articleIndex,
      article.title
    );

    for (const [svgOffset, svgAsset] of inlineSvgAssets.entries()) {
      onProgress({
        message: `正在写入 SVG ${svgOffset + 1}/${inlineSvgAssets.length}`,
        currentTitle: article.title,
        failedImageCount: failedImages.length
      });
      await zip.addText(`${rootPath}${svgAsset.localPath}`, svgAsset.content);
    }

    const markdown = articleToMarkdown(article, htmlWithLocalAssets, exportedAt);
    await zip.addText(`${rootPath}${articleMarkdownFilename(articleIndex, total, article.title)}`, markdown);
  }

  if (failedImages.length > 0) {
    await zip.addText(`${rootPath}FAILED_IMAGES.md`, createFailedImagesMarkdown(failedImages));
  }

  onProgress({
    message: '正在完成压缩包',
    failedImageCount: failedImages.length
  });

  await yieldToBrowser();

  const blob = zip.build();

  return {
    blob,
    fileName: `${rootName}.zip`,
    failedImages
  };
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

function createIndexMarkdown(articles: StoredArticle[], timestamp: string): string {
  const total = articles.length;
  const lines = [
    '# 极客时间课程导出',
    '',
    `- 文章数量: ${total}`,
    `- 导出时间: ${timestamp}`,
    '',
    '## 目录',
    ''
  ];

  for (const [offset, article] of articles.entries()) {
    const index = offset + 1;
    const fileName = articleMarkdownFilename(index, total, article.title);
    lines.push(`- [${markdownLinkLabel(`${index}. ${article.title}`)}](<./${markdownLinkTarget(fileName)}>)`);
  }

  return `${lines.join('\n')}\n`;
}

function createFailedImagesMarkdown(failedImages: FailedImage[]): string {
  const lines = ['# 下载失败的图片', ''];

  for (const item of failedImages) {
    lines.push(`- ${item.articleTitle} (${item.articleId})`);
    lines.push(`  - ${item.remoteUrl}`);
    lines.push(`  - ${item.reason}`);
  }

  return `${lines.join('\n')}\n`;
}

function formatBytes(value: number): string {
  if (value < 1024) {
    return `${value} B`;
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }

  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}
