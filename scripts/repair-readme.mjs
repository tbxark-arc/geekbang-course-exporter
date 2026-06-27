#!/usr/bin/env node

import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const README_FILE_NAME = 'README.md';
const IGNORED_MARKDOWN_FILES = new Set(['readme.md', 'failed_images.md']);
const collator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base'
});

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help || !options.folder) {
    printUsage(options.help ? 0 : 1);
    return;
  }

  const rootDir = path.resolve(options.folder);
  const rootStats = await stat(rootDir).catch(() => null);
  if (!rootStats?.isDirectory()) {
    throw new Error(`目标路径不是文件夹：${rootDir}`);
  }

  const markdownFiles = await findMarkdownFiles(rootDir, {
    recursive: options.recursive
  });

  if (markdownFiles.length === 0) {
    throw new Error(`没有找到可加入目录的 Markdown 文章：${rootDir}`);
  }

  const articles = await Promise.all(
    markdownFiles.map(async (relativePath) => {
      const absolutePath = path.join(rootDir, relativePath);
      const content = await readFile(absolutePath, 'utf8');
      return {
        relativePath,
        title: extractTitle(content, relativePath)
      };
    })
  );

  articles.sort(compareArticles);

  const readme = createReadmeMarkdown({
    articleCount: articles.length,
    generatedAt: formatLocalTimestamp(),
    articles
  });

  if (options.dryRun) {
    process.stdout.write(readme);
    return;
  }

  const outputPath = path.resolve(rootDir, options.output ?? README_FILE_NAME);
  await writeFile(outputPath, readme, 'utf8');
  console.log(`已生成 ${outputPath}`);
  console.log(`目录项 ${articles.length} 个`);
}

function parseArgs(args) {
  const options = {
    dryRun: false,
    help: false,
    recursive: false,
    output: undefined,
    folder: undefined
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }

    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }

    if (arg === '--recursive') {
      options.recursive = true;
      continue;
    }

    if (arg === '--output') {
      const output = args[index + 1];
      if (!output || output.startsWith('-')) {
        throw new Error('--output 需要跟一个文件名');
      }
      options.output = output;
      index += 1;
      continue;
    }

    if (!options.folder) {
      options.folder = arg;
      continue;
    }

    throw new Error(`无法识别的参数：${arg}`);
  }

  return options;
}

function printUsage(exitCode) {
  const scriptName = path.basename(fileURLToPath(import.meta.url));
  const usage = [
    `用法: node scripts/${scriptName} <导出文件夹> [选项]`,
    '',
    '选项:',
    '  --recursive        递归扫描子目录里的 .md 文件',
    '  --output <file>    指定输出文件名，默认 README.md',
    '  --dry-run          只打印新 README 内容，不写入文件',
    '  -h, --help         显示帮助',
    '',
    '示例:',
    `  node scripts/${scriptName} ~/Downloads/geekbang-course`,
    `  node scripts/${scriptName} ~/Downloads/geekbang-course --dry-run`
  ].join('\n');

  const stream = exitCode === 0 ? process.stdout : process.stderr;
  stream.write(`${usage}\n`);
  process.exitCode = exitCode;
}

async function findMarkdownFiles(rootDir, options) {
  const files = [];

  async function visit(currentDir, relativeDir) {
    const entries = await readdir(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue;
      }

      const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      const absolutePath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        if (options.recursive && entry.name !== 'node_modules') {
          await visit(absolutePath, relativePath);
        }
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (!entry.name.toLowerCase().endsWith('.md')) {
        continue;
      }

      if (IGNORED_MARKDOWN_FILES.has(entry.name.toLowerCase())) {
        continue;
      }

      files.push(relativePath);
    }
  }

  await visit(rootDir, '');
  return files;
}

function extractTitle(content, relativePath) {
  const titleLine = content
    .split(/\r?\n/)
    .find((line) => /^#\s+\S/.test(line));

  if (titleLine) {
    return titleLine.replace(/^#\s+/, '').trim();
  }

  return path.basename(relativePath, path.extname(relativePath)).replace(/^\d+[-_.\s]*/, '').trim();
}

function createReadmeMarkdown({ articleCount, generatedAt, articles }) {
  const lines = [
    '# 极客时间课程导出',
    '',
    `- 文章数量: ${articleCount}`,
    `- README 生成时间: ${generatedAt}`,
    '',
    '## 目录',
    ''
  ];

  for (const [offset, article] of articles.entries()) {
    const index = offset + 1;
    const title = markdownLinkLabel(`${index}. ${article.title}`);
    const target = markdownLinkDestination(`./${article.relativePath}`);
    lines.push(`- [${title}](${target})`);
  }

  return `${lines.join('\n')}\n`;
}

function markdownLinkDestination(targetPath) {
  return `<${markdownLinkTarget(targetPath)}>`;
}

function markdownLinkTarget(targetPath) {
  return targetPath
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

function markdownLinkLabel(text) {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .trim();
}

function compareArticles(a, b) {
  const aIndex = leadingNumber(a.relativePath);
  const bIndex = leadingNumber(b.relativePath);

  if (aIndex !== null && bIndex !== null && aIndex !== bIndex) {
    return aIndex - bIndex;
  }

  if (aIndex !== null && bIndex === null) {
    return -1;
  }

  if (aIndex === null && bIndex !== null) {
    return 1;
  }

  return collator.compare(a.relativePath, b.relativePath);
}

function leadingNumber(relativePath) {
  const fileName = path.basename(relativePath);
  const match = fileName.match(/^(\d+)/);
  return match ? Number(match[1]) : null;
}

function formatLocalTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

export {
  createReadmeMarkdown,
  extractTitle,
  markdownLinkDestination,
  markdownLinkLabel,
  markdownLinkTarget
};
