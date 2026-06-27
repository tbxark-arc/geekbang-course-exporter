import { DEFAULT_NAVIGATION_DELAY_MS } from './config';
import { fetchArticle } from './api';
import { ExportPanel } from './ui';
import { buildCourseZip, downloadBlob } from './zip';
import {
  addOrderedArticle,
  clearJobState,
  createInitialState,
  loadJobState,
  putArticle,
  saveJobState,
  toStoredArticle
} from './storage';
import type { ArticlePayload, ExportJobState } from './types';
import {
  articleUrl,
  getNeighborId,
  nowIso,
  parseArticleId,
  toErrorMessage,
  uniquePush
} from './utils';

let navigationTimer: number | null = null;
let countdownTimer: number | null = null;
let running = false;

type NavigationReason = 'previous' | 'next' | 'target';

const panel = new ExportPanel({
  onStart: () => void startExport(),
  onPause: () => void pauseExport(),
  onResume: () => void resumeExport(),
  onCancel: () => void cancelExport(),
  onClear: () => void clearExportCache()
});

void bootstrap();

async function bootstrap(): Promise<void> {
  const state = await loadJobState();
  panel.render(state, { message: state ? '检测到本地任务状态' : undefined });

  if (state && !state.paused && (state.phase === 'finding-first' || state.phase === 'collecting' || state.phase === 'exporting')) {
    await processCurrentPage();
  }
}

async function startExport(): Promise<void> {
  clearNavigationTimer();

  const currentId = parseArticleId(window.location.href);
  if (!currentId) {
    panel.render(null, { message: '当前页面不是极客时间文章页' });
    return;
  }

  const state = createInitialState(currentId);
  await saveJobState(state);
  panel.render(state, { message: '开始查找第一篇文章' });
  await processCurrentPage();
}

async function pauseExport(): Promise<void> {
  clearNavigationTimer();
  const state = await loadJobState();
  if (!state) {
    panel.render(null);
    return;
  }

  const nextState: ExportJobState = {
    ...state,
    paused: true,
    phase: state.phase === 'exporting' ? state.phase : state.phase
  };
  await saveJobState(nextState);
  panel.render(nextState, { message: '已暂停，当前页面不会继续跳转' });
}

async function resumeExport(): Promise<void> {
  const state = await loadJobState();
  if (!state) {
    panel.render(null);
    return;
  }

  const nextState: ExportJobState = {
    ...state,
    paused: false,
    lastError: undefined
  };
  await saveJobState(nextState);
  panel.render(nextState, { message: '继续导出' });
  await processCurrentPage();
}

async function cancelExport(): Promise<void> {
  clearNavigationTimer();
  await clearJobState();
  panel.render(null, { message: '任务已取消' });
}

async function clearExportCache(): Promise<void> {
  clearNavigationTimer();
  await clearJobState();
  panel.render(null, { message: '缓存已清理' });
}

async function processCurrentPage(): Promise<void> {
  if (running) {
    return;
  }

  running = true;

  try {
    const state = await loadJobState();
    if (!state) {
      panel.render(null);
      return;
    }

    if (state.paused) {
      panel.render(state, { message: '任务已暂停' });
      return;
    }

    if (state.phase === 'exporting') {
      await exportZipFromState(state);
      return;
    }

    const pageId = parseArticleId(window.location.href);
    if (!pageId) {
      await markError(state, '当前页面不是极客时间文章页');
      return;
    }

    if (state.currentId && state.currentId !== pageId) {
      scheduleNavigation(state.currentId, 'target');
      return;
    }

    panel.render(state, { message: `正在读取文章 ${pageId}` });
    const article = await fetchArticle(pageId);

    if (state.phase === 'finding-first') {
      await handleFindingFirst(article);
      return;
    }

    if (state.phase === 'collecting') {
      await handleCollecting(article);
      return;
    }

    panel.render(state);
  } catch (error) {
    const state = await loadJobState();
    if (state) {
      await markError(state, toErrorMessage(error));
    } else {
      panel.render(null, { message: toErrorMessage(error) });
    }
  } finally {
    running = false;
  }
}

async function handleFindingFirst(article: ArticlePayload): Promise<void> {
  const stored = toStoredArticle(article);
  const liveState = await loadJobState();
  if (!liveState) {
    panel.render(null);
    return;
  }

  if (liveState.paused) {
    const pausedState = {
      ...putArticle(liveState, stored),
      findingVisited: uniquePush(liveState.findingVisited, stored.id),
      currentId: stored.id
    };
    await saveJobState(pausedState);
    panel.render(pausedState, { message: '已暂停，当前文章已缓存' });
    return;
  }

  const leftId = getNeighborId(article.neighbors?.left);
  let nextState = putArticle(liveState, stored);
  nextState = {
    ...nextState,
    findingVisited: uniquePush(nextState.findingVisited, stored.id),
    currentId: stored.id
  };

  if (leftId && !nextState.findingVisited.includes(leftId)) {
    nextState = {
      ...nextState,
      currentId: leftId
    };
    await saveJobState(nextState);
    scheduleNavigation(leftId, 'previous');
    return;
  }

  nextState = {
    ...nextState,
    phase: 'collecting',
    firstArticleId: stored.id,
    currentId: stored.id,
    order: [],
    collectingVisited: []
  };
  await saveJobState(nextState);
  panel.render(nextState, { message: '已定位第一篇，开始按顺序抓取' });
  await handleCollecting(article);
}

async function handleCollecting(article: ArticlePayload): Promise<void> {
  const stored = toStoredArticle(article);
  const liveState = await loadJobState();
  if (!liveState) {
    panel.render(null);
    return;
  }

  if (liveState.paused) {
    const pausedState = {
      ...addOrderedArticle(putArticle(liveState, stored), stored.id),
      currentId: stored.id
    };
    await saveJobState(pausedState);
    panel.render(pausedState, { message: '已暂停，当前文章已缓存' });
    return;
  }

  const rightId = getNeighborId(article.neighbors?.right);
  let nextState = putArticle(liveState, stored);
  nextState = addOrderedArticle(nextState, stored.id);

  if (rightId && !nextState.collectingVisited.includes(rightId)) {
    nextState = {
      ...nextState,
      phase: 'collecting',
      currentId: rightId
    };
    await saveJobState(nextState);
    scheduleNavigation(rightId, 'next');
    return;
  }

  nextState = {
    ...nextState,
    phase: 'exporting',
    currentId: stored.id
  };
  await saveJobState(nextState);
  panel.render(nextState, { message: '文章抓取完成，开始打包' });
  await exportZipFromState(nextState);
}

async function exportZipFromState(state: ExportJobState): Promise<void> {
  const articles = state.order
    .map((id) => state.articles[String(id)])
    .filter((article): article is NonNullable<typeof article> => Boolean(article));

  if (articles.length === 0) {
    await markError(state, '没有可导出的文章');
    return;
  }

  const exportingState: ExportJobState = {
    ...state,
    phase: 'exporting',
    paused: false,
    lastError: undefined
  };
  await saveJobState(exportingState);

  const result = await buildCourseZip(articles, (progress) => {
    panel.render(exportingState, {
      message: progress.message,
      currentTitle: progress.currentTitle,
      failedImageCount: progress.failedImageCount
    });
  });

  const liveState = await loadJobState();
  if (!liveState || liveState.phase !== 'exporting') {
    panel.render(liveState, { message: '导出已取消' });
    return;
  }

  downloadBlob(result.blob, result.fileName);

  const completedState: ExportJobState = {
    ...liveState,
    phase: 'completed',
    exportedAt: nowIso(),
    failedImages: result.failedImages,
    lastTitle: articles.at(-1)?.title
  };
  await saveJobState(completedState);
  panel.render(completedState, {
    message: `已生成 ${result.fileName}`,
    failedImageCount: result.failedImages.length
  });
}

async function markError(state: ExportJobState, message: string): Promise<void> {
  clearNavigationTimer();
  const nextState: ExportJobState = {
    ...state,
    phase: 'error',
    paused: false,
    lastError: message
  };
  await saveJobState(nextState);
  panel.render(nextState);
}

function scheduleNavigation(articleId: number, reason: NavigationReason): void {
  clearNavigationTimer();

  const deadline = Date.now() + DEFAULT_NAVIGATION_DELAY_MS;
  const renderCountdown = async () => {
    const state = await loadJobState();
    if (!state || state.paused || state.phase === 'error' || state.phase === 'completed' || state.phase === 'exporting') {
      clearNavigationTimer();
      return;
    }

    const secondsLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    panel.render(state, {
      message: navigationMessage(reason, articleId, secondsLeft)
    });
  };

  void renderCountdown();
  countdownTimer = window.setInterval(() => {
    void renderCountdown();
  }, 1_000);

  navigationTimer = window.setTimeout(() => {
    clearCountdownTimer();
    window.location.assign(articleUrl(articleId));
  }, DEFAULT_NAVIGATION_DELAY_MS);
}

function clearNavigationTimer(): void {
  if (navigationTimer !== null) {
    window.clearTimeout(navigationTimer);
    navigationTimer = null;
  }

  clearCountdownTimer();
}

function clearCountdownTimer(): void {
  if (countdownTimer !== null) {
    window.clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

function navigationMessage(reason: NavigationReason, articleId: number, secondsLeft: number): string {
  if (reason === 'previous') {
    return `找到上一篇，${secondsLeft} 秒后跳转`;
  }

  if (reason === 'next') {
    return `已保存当前文章，${secondsLeft} 秒后跳转下一篇`;
  }

  return `等待跳转到文章 ${articleId}，${secondsLeft} 秒后跳转`;
}
