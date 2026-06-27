export type ArticleId = number;

export type JobPhase =
  | 'idle'
  | 'finding-first'
  | 'collecting'
  | 'paused'
  | 'exporting'
  | 'completed'
  | 'error';

export interface ArticleNeighbor {
  id?: number | string | null;
  article_title?: string;
}

export interface ArticlePayload {
  id: number | string;
  article_title: string;
  article_content: string;
  article_cshort?: string;
  article_summary?: string;
  author_name?: string;
  product_id?: number;
  column_id?: number;
  neighbors?: {
    left?: ArticleNeighbor | null;
    right?: ArticleNeighbor | null;
  };
}

export interface ArticleApiResponse {
  code: number;
  data?: ArticlePayload;
  error?: {
    msg?: string;
    message?: string;
  };
  message?: string;
}

export interface StoredArticle {
  id: ArticleId;
  title: string;
  html: string;
  url: string;
  fetchedAt: string;
  authorName?: string;
  summary?: string;
  productId?: number;
  columnId?: number;
}

export interface FailedImage {
  articleId: ArticleId;
  articleTitle: string;
  remoteUrl: string;
  reason: string;
}

export interface ExportJobState {
  version: 1;
  phase: JobPhase;
  paused: boolean;
  startedFromId: ArticleId;
  currentId: ArticleId | null;
  firstArticleId: ArticleId | null;
  requestedAt: string;
  updatedAt: string;
  exportedAt?: string;
  lastTitle?: string;
  lastError?: string;
  findingVisited: ArticleId[];
  collectingVisited: ArticleId[];
  order: ArticleId[];
  articles: Record<string, StoredArticle>;
  failedImages: FailedImage[];
}

export interface BuildZipProgress {
  message: string;
  currentTitle?: string;
  failedImageCount: number;
}

export interface BuildZipResult {
  blob: Blob;
  fileName: string;
  failedImages: FailedImage[];
}
