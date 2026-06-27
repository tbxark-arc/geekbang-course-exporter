import { PANEL_ID } from './config';
import type { ExportJobState, JobPhase } from './types';

export interface PanelCallbacks {
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onClear: () => void;
}

export interface RenderOptions {
  message?: string;
  currentTitle?: string;
  failedImageCount?: number;
}

export class ExportPanel {
  private readonly root: HTMLDivElement;
  private readonly status: HTMLDivElement;
  private readonly detail: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly startButton: HTMLButtonElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private readonly clearButton: HTMLButtonElement;

  constructor(callbacks: PanelCallbacks) {
    const existing = document.getElementById(PANEL_ID);
    if (existing) {
      existing.remove();
    }

    injectStyle();

    this.root = document.createElement('div');
    this.root.id = PANEL_ID;
    this.root.innerHTML = `
      <div class="gce-title">极客时间导出</div>
      <div class="gce-status"></div>
      <div class="gce-current"></div>
      <div class="gce-actions">
        <button type="button" data-action="start">开始导出</button>
        <button type="button" data-action="pause">暂停</button>
        <button type="button" data-action="resume">继续</button>
        <button type="button" data-action="cancel">取消</button>
        <button type="button" data-action="clear">清理缓存</button>
      </div>
      <div class="gce-detail"></div>
    `;

    document.body.append(this.root);

    this.status = this.root.querySelector('.gce-status')!;
    this.title = this.root.querySelector('.gce-current')!;
    this.detail = this.root.querySelector('.gce-detail')!;
    this.startButton = this.root.querySelector('[data-action="start"]')!;
    this.pauseButton = this.root.querySelector('[data-action="pause"]')!;
    this.resumeButton = this.root.querySelector('[data-action="resume"]')!;
    this.cancelButton = this.root.querySelector('[data-action="cancel"]')!;
    this.clearButton = this.root.querySelector('[data-action="clear"]')!;

    this.startButton.addEventListener('click', callbacks.onStart);
    this.pauseButton.addEventListener('click', callbacks.onPause);
    this.resumeButton.addEventListener('click', callbacks.onResume);
    this.cancelButton.addEventListener('click', callbacks.onCancel);
    this.clearButton.addEventListener('click', callbacks.onClear);
  }

  render(state: ExportJobState | null, options: RenderOptions = {}): void {
    const phase = state?.phase ?? 'idle';
    const isActive = state ? isActivePhase(state.phase) : false;
    const paused = Boolean(state?.paused);
    const articleCount = state?.order.length ?? 0;
    const cachedCount = state ? Object.keys(state.articles).length : 0;
    const failedImages = options.failedImageCount ?? state?.failedImages.length ?? 0;

    this.status.textContent = `${phaseLabel(phase, paused)} | 已排序 ${articleCount} 篇 | 已缓存 ${cachedCount} 篇 | 图片失败 ${failedImages}`;
    this.title.textContent = options.currentTitle ?? state?.lastTitle ?? '';
    this.detail.textContent = state?.lastError ?? options.message ?? '';

    this.startButton.disabled = isActive && !paused;
    this.pauseButton.disabled = !isActive || paused || phase === 'exporting';
    this.resumeButton.disabled = !state || !paused;
    this.cancelButton.disabled = !isActive && !paused;
    this.clearButton.disabled = !state;
  }
}

function phaseLabel(phase: JobPhase, paused: boolean): string {
  if (paused) {
    return '已暂停';
  }

  const labels: Record<JobPhase, string> = {
    idle: '未开始',
    'finding-first': '查找第一篇',
    collecting: '抓取文章',
    paused: '已暂停',
    exporting: '打包导出',
    completed: '已完成',
    error: '出错'
  };

  return labels[phase];
}

function isActivePhase(phase: JobPhase): boolean {
  return phase === 'finding-first' || phase === 'collecting' || phase === 'exporting';
}

function injectStyle(): void {
  const css = `
    #${PANEL_ID} {
      position: fixed;
      right: 18px;
      bottom: 18px;
      z-index: 2147483647;
      width: 300px;
      box-sizing: border-box;
      padding: 12px;
      border: 1px solid rgba(16, 24, 40, 0.16);
      border-radius: 8px;
      background: #fff;
      color: #101828;
      box-shadow: 0 12px 32px rgba(16, 24, 40, 0.18);
      font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    #${PANEL_ID} .gce-title {
      font-weight: 700;
      margin-bottom: 6px;
    }

    #${PANEL_ID} .gce-status,
    #${PANEL_ID} .gce-current,
    #${PANEL_ID} .gce-detail {
      word-break: break-word;
      margin-top: 6px;
    }

    #${PANEL_ID} .gce-current {
      color: #344054;
    }

    #${PANEL_ID} .gce-detail {
      color: #667085;
      min-height: 18px;
    }

    #${PANEL_ID} .gce-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }

    #${PANEL_ID} button {
      border: 1px solid #d0d5dd;
      border-radius: 6px;
      background: #f9fafb;
      color: #101828;
      cursor: pointer;
      padding: 5px 8px;
      font: inherit;
    }

    #${PANEL_ID} button:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }
  `;

  if (typeof GM_addStyle === 'function') {
    GM_addStyle(css);
    return;
  }

  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
}
