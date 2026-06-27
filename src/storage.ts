import { createStore, del, get, set } from 'idb-keyval';
import { EXPORTER_VERSION, STORAGE_KEY } from './config';
import type { ArticlePayload, ExportJobState, StoredArticle } from './types';
import { articleUrl, nowIso, normalizeArticleId, uniquePush } from './utils';

const store = createStore('geekbang-course-exporter', 'jobs');

export async function loadJobState(): Promise<ExportJobState | null> {
  const state = await get<ExportJobState>(STORAGE_KEY, store);
  return state?.version === EXPORTER_VERSION ? state : null;
}

export async function saveJobState(state: ExportJobState): Promise<void> {
  await set(STORAGE_KEY, { ...state, updatedAt: nowIso() }, store);
}

export async function clearJobState(): Promise<void> {
  await del(STORAGE_KEY, store);
}

export function createInitialState(startedFromId: number): ExportJobState {
  const now = nowIso();
  return {
    version: EXPORTER_VERSION,
    phase: 'finding-first',
    paused: false,
    startedFromId,
    currentId: startedFromId,
    firstArticleId: null,
    requestedAt: now,
    updatedAt: now,
    findingVisited: [],
    collectingVisited: [],
    order: [],
    articles: {},
    failedImages: []
  };
}

export function toStoredArticle(payload: ArticlePayload): StoredArticle {
  const id = normalizeArticleId(payload.id);
  if (!id) {
    throw new Error('文章 ID 无效，无法保存');
  }

  return {
    id,
    title: payload.article_title,
    html: payload.article_content,
    url: articleUrl(id),
    fetchedAt: nowIso(),
    authorName: payload.author_name,
    summary: payload.article_summary ?? payload.article_cshort,
    productId: payload.product_id,
    columnId: payload.column_id
  };
}

export function putArticle(state: ExportJobState, article: StoredArticle): ExportJobState {
  return {
    ...state,
    articles: {
      ...state.articles,
      [String(article.id)]: article
    },
    lastTitle: article.title
  };
}

export function addOrderedArticle(state: ExportJobState, articleId: number): ExportJobState {
  return {
    ...state,
    collectingVisited: uniquePush(state.collectingVisited, articleId),
    order: uniquePush(state.order, articleId)
  };
}
