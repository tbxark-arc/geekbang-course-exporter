import { ARTICLE_API_URL } from './config';
import type { ArticleApiResponse, ArticlePayload } from './types';
import { normalizeArticleId } from './utils';

export async function fetchArticle(articleId: number): Promise<ArticlePayload> {
  const response = await window.fetch(ARTICLE_API_URL, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      id: articleId,
      include_neighbors: true,
      is_freelyread: true
    })
  });

  if (!response.ok) {
    throw new Error(`文章接口请求失败：HTTP ${response.status}`);
  }

  const payload = (await response.json()) as ArticleApiResponse;
  if (payload.code !== 0 || !payload.data) {
    const message = payload.error?.msg ?? payload.error?.message ?? payload.message ?? `接口返回 code=${payload.code}`;
    throw new Error(`文章接口返回异常：${message}`);
  }

  const id = normalizeArticleId(payload.data.id);
  if (!id) {
    throw new Error('文章接口返回了无效文章 ID');
  }

  return {
    ...payload.data,
    id
  };
}
