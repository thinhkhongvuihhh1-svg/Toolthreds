import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardPaste,
  Edit3,
  ListOrdered,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  StickyNote,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  CommentMode,
  QueueExecutionMode,
  STAGE_LABELS_VI,
  TASK_PRIORITY_LABELS_VI,
  TASK_PRIORITY_WEIGHT,
  TaskPriority,
  VideoJob,
} from '../types/studio';
import { NumericInput } from './NumericInput';

interface QueueWorkspaceProps {
  inputMode: 'urls' | 'manual';
  onInputModeChange: (m: 'urls' | 'manual') => void;
  batchInput: string;
  onBatchInputChange: (val: string) => void;
  commentMode: CommentMode;
  onCommentModeChange: (m: CommentMode) => void;
  maxComments: number;
  onMaxCommentsChange: (n: number) => void;
  voiceSpeed: number;
  onVoiceSpeedChange: (n: number) => void;
  newTaskPriority: TaskPriority;
  onNewTaskPriorityChange: (p: TaskPriority) => void;
  hideUsername: boolean;
  onHideUsernameChange: (v: boolean) => void;
  requireReview: boolean;
  onRequireReviewChange: (v: boolean) => void;

  jobs: VideoJob[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  queueExecutionMode: QueueExecutionMode;
  onQueueExecutionModeChange: (m: QueueExecutionMode) => void;
  queuePaused: boolean;
  onToggleQueuePaused: () => void;
  maxRenderWorkers: number;
  onChangeMaxRenderWorkers: (n: number) => void;

  onLoadDemo: () => void;
  onOpenKeepImport: () => void;
  onEnqueue: (startImmediately?: boolean) => void;
  onInspectJob: (jobId: string) => void;
  onApproveAllWaiting: () => void;
  onWatchJob: (jobId: string) => void;
  onStopAll: () => void;
  onChangeJobPriority: (jobId: string, priority: TaskPriority) => void;
  onMoveQueueJob: (jobId: string, delta: -1 | 1) => void;
  onRunJobNow: (jobId: string) => void;
  onRemoveJob: (jobId: string) => void;
  onClearFinished: () => void;
}

const ACTIVE_STAGES = new Set(['scraping', 'normalizing', 'synthesizing', 'rendering']);

function sortJobsForDisplay(jobs: VideoJob[], mode: QueueExecutionMode): VideoJob[] {
  const rankBucket = (j: VideoJob): number => {
    if (ACTIVE_STAGES.has(j.stage)) return 0;
    if (j.stage === 'queued') return 1;
    if (j.stage === 'awaiting_review') return 2;
    return 3;
  };

  return [...jobs].sort((a, b) => {
    const ba = rankBucket(a);
    const bb = rankBucket(b);
    if (ba !== bb) return ba - bb;
    if (ba === 1 && mode === 'priority') {
      const pw = TASK_PRIORITY_WEIGHT[b.priority] - TASK_PRIORITY_WEIGHT[a.priority];
      if (pw !== 0) return pw;
    }
    if (ba <= 2) {
      return a.queueOrder - b.queueOrder;
    }
    return b.queueOrder - a.queueOrder;
  });
}

export const QueueWorkspace: React.FC<QueueWorkspaceProps> = ({
  inputMode,
  onInputModeChange,
  batchInput,
  onBatchInputChange,
  commentMode,
  onCommentModeChange,
  maxComments,
  onMaxCommentsChange,
  voiceSpeed,
  onVoiceSpeedChange,
  newTaskPriority,
  onNewTaskPriorityChange,
  hideUsername,
  onHideUsernameChange,
  requireReview,
  onRequireReviewChange,
  jobs,
  selectedJobId,
  onSelectJob,
  queueExecutionMode,
  onQueueExecutionModeChange,
  queuePaused,
  onToggleQueuePaused,
  maxRenderWorkers,
  onChangeMaxRenderWorkers,
  onLoadDemo,
  onOpenKeepImport,
  onEnqueue,
  onInspectJob,
  onApproveAllWaiting,
  onWatchJob,
  onStopAll,
  onChangeJobPriority,
  onMoveQueueJob,
  onRunJobNow,
  onRemoveJob,
  onClearFinished,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const orderedJobs = useMemo(
    () => sortJobsForDisplay(jobs, queueExecutionMode),
    [jobs, queueExecutionMode]
  );

  const queuedIds = useMemo(
    () => orderedJobs.filter((j) => j.stage === 'queued').map((j) => j.jobId),
    [orderedJobs]
  );

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orderedJobs;
    return orderedJobs.filter(
      (j) =>
        j.jobId.toLowerCase().includes(q) ||
        j.titleSlug.toLowerCase().includes(q) ||
        j.statusDetail.toLowerCase().includes(q) ||
        TASK_PRIORITY_LABELS_VI[j.priority].toLowerCase().includes(q)
    );
  }, [orderedJobs, searchQuery]);

  const avgProgress = useMemo(() => {
    if (!jobs.length) return 0;
    return Math.round(jobs.reduce((acc, j) => acc + j.progressPct, 0) / jobs.length);
  }, [jobs]);

  const queuedCount = jobs.filter((j) => j.stage === 'queued').length;
  const runningCount = jobs.filter((j) => ACTIVE_STAGES.has(j.stage)).length;
  const waitingReviewCount = jobs.filter((j) => j.stage === 'awaiting_review').length;
  const finishedCount = jobs.filter(
    (j) => j.stage === 'completed' || j.stage === 'failed' || j.stage === 'cancelled'
  ).length;

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        onBatchInputChange(batchInput.trim() ? `${batchInput.trim()}\n${text.trim()}` : text.trim());
      }
    } catch {
      // Clipboard read permission denied in iframe; ignore silently
    }
  };

  return (
    <div className="space-y-4">
      {/* Batch Ingestion Card */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Nhập Bài Viết Threads (Thêm Tác Vụ Vào Hàng Đợi)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenKeepImport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <StickyNote className="w-3.5 h-3.5" />
              Nhập từ Google Drive
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" />
              Bài Mẫu Video 1
            </button>
            <button
              type="button"
              onClick={handlePaste}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Dán Link
            </button>
          </div>
        </div>

        {/* Mode Segmented Control */}
        <div className="inline-flex p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg">
          <button
            type="button"
            onClick={() => onInputModeChange('urls')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              inputMode === 'urls'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Dán Lô Link Threads
          </button>
          <button
            type="button"
            onClick={() => onInputModeChange('manual')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              inputMode === 'manual'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Tự Nhập Kịch Bản
          </button>
        </div>

        <textarea
          rows={5}
          value={batchInput}
          onChange={(e) => onBatchInputChange(e.target.value)}
          placeholder={
            inputMode === 'urls'
              ? 'Dán 1 hoặc nhiều đường link bài viết Threads (mỗi dòng 1 link)...\nVí dụ:\nhttps://www.threads.com/share/BBVis3VzQ2\nhttps://www.threads.com/@yumemikawa/post/ABC123'
              : 'Nhập kịch bản theo mẫu (các đoạn cách nhau bằng 1 dòng trống, ngăn cách nhiều video bằng ===):\n@yumemikawa | 7800: Nội dung bài gốc...\n\n@threednatam_ | 1100: Bình luận nổi bật...'
          }
          className="w-full px-3 py-2.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />

        {/* Options Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <label className="md:col-span-4 block">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Chế độ lấy bình luận
            </span>
            <select
              value={commentMode}
              onChange={(e) => onCommentModeChange(e.target.value as CommentMode)}
              className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
            >
              <option value="top_likes_with_author">Nhiều tim · Gồm cả tác giả</option>
              <option value="top_likes_no_author">Nhiều tim · Không lấy tác giả</option>
              <option value="author_only">Chỉ bình luận của tác giả (Kể chuyện)</option>
            </select>
          </label>
          <div className="md:col-span-3 block">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Số bình luận
            </span>
            <NumericInput
              ariaLabel="Số bình luận"
              min={1}
              max={20}
              step={1}
              integer
              fallback={6}
              showSteppers
              value={maxComments}
              onChange={onMaxCommentsChange}
            />
          </div>
          <div className="md:col-span-2 block">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Tốc độ đọc
            </span>
            <NumericInput
              ariaLabel="Tốc độ đọc"
              min={0.75}
              max={1.8}
              step={0.05}
              fallback={1.2}
              showSteppers
              value={voiceSpeed}
              onChange={onVoiceSpeedChange}
            />
          </div>
          <label className="md:col-span-3 block">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Độ ưu tiên tác vụ
            </span>
            <select
              value={newTaskPriority}
              onChange={(e) => onNewTaskPriorityChange(e.target.value as TaskPriority)}
              className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
            >
              <option value="high">Cao (Ưu tiên chạy trước)</option>
              <option value="normal">Bình thường</option>
              <option value="low">Thấp (Chạy sau)</option>
            </select>
          </label>
        </div>

        {/* Checkboxes + Primary CTAs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={hideUsername}
                onChange={(e) => onHideUsernameChange(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
              />
              Che tên tài khoản
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={requireReview}
                onChange={(e) => onRequireReviewChange(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
              />
              Duyệt và sửa từ viết tắt trước khi xuất
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEnqueue(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Thêm Vào Danh Sách Chờ
            </button>
            <button
              type="button"
              onClick={() => onEnqueue(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              Thêm & Chạy Ngay
            </button>
          </div>
        </div>
      </section>

      {/* Task Queue Scheduler & Table */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <ListOrdered className="w-4 h-4 text-blue-500" />
              Hệ Thống Hàng Đợi Công Việc
            </h2>
            <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              Chờ: {queuedCount} · Đang chạy: {runningCount}/{maxRenderWorkers} · Xong: {finishedCount}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleQueuePaused}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                queuePaused
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'border border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
              }`}
            >
              {queuePaused ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Chạy Hàng Đợi {queuedCount > 0 ? `(${queuedCount})` : ''}
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Tạm Dừng Hàng Đợi
                </>
              )}
            </button>

            <button
              type="button"
              disabled={waitingReviewCount === 0}
              onClick={onApproveAllWaiting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Duyệt Chờ {waitingReviewCount > 0 ? `(${waitingReviewCount})` : ''}
            </button>

            <button
              type="button"
              disabled={!selectedJobId}
              onClick={() => selectedJobId && onWatchJob(selectedJobId)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Xem MP4
            </button>

            {finishedCount > 0 && (
              <button
                type="button"
                onClick={onClearFinished}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Dọn Đã Xong
              </button>
            )}

            <button
              type="button"
              onClick={onStopAll}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" />
              Dừng Lô
            </button>
          </div>
        </div>

        {/* Queue Policy Bar */}
        <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 text-xs">
          <label className="inline-flex items-center gap-2">
            <span className="text-zinc-500 dark:text-zinc-400 font-medium">Thứ tự thực thi:</span>
            <select
              value={queueExecutionMode}
              onChange={(e) => onQueueExecutionModeChange(e.target.value as QueueExecutionMode)}
              className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
            >
              <option value="priority">Theo độ ưu tiên (Cao → Bình thường → Thấp)</option>
              <option value="fifo">Theo thứ tự thêm vào (FIFO)</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-2">
            <span className="text-zinc-500 dark:text-zinc-400 font-medium">Chạy đồng thời:</span>
            <select
              value={maxRenderWorkers}
              onChange={(e) => onChangeMaxRenderWorkers(Number(e.target.value) || 1)}
              className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
            >
              <option value={1}>1 tác vụ (Tuần tự nghiêm ngặt)</option>
              <option value={2}>2 tác vụ song song</option>
              <option value={3}>3 tác vụ song song</option>
              <option value={4}>4 tác vụ song song</option>
            </select>
          </label>

          {queuePaused && (
            <span className="text-amber-600 dark:text-amber-400 font-medium">
              Hàng đợi đang tạm dừng — tác vụ mới sẽ xếp vào danh sách chờ.
            </span>
          )}
        </div>

        {/* Overall Batch Progress Bar */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-2 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${avgProgress}%` }}
            />
          </div>
          <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 w-10 text-right">
            {avgProgress}%
          </span>
        </div>

        {/* Filter */}
        <div className="relative max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm mã, chủ đề hoặc ưu tiên..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100"
          />
        </div>

        {waitingReviewCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
            <span>
              Có <strong className="font-mono tabular-nums">{waitingReviewCount}</strong> bài đã lấy nội dung xong và đang chờ bạn duyệt trước khi xuất MP4.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const firstWaiting = jobs.find((j) => j.stage === 'awaiting_review');
                  if (firstWaiting) onInspectJob(firstWaiting.jobId);
                }}
                className="px-2.5 py-1 rounded-md border border-amber-400 dark:border-amber-700 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                Mở Duyệt Kịch Bản
              </button>
              <button
                type="button"
                onClick={onApproveAllWaiting}
                className="px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold"
              >
                Xuất MP4 Ngay ({waitingReviewCount})
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        {filteredJobs.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Chưa có tác vụ nào trong hàng đợi
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 mb-3">
              Dán link Threads rồi bấm “Thêm Vào Danh Sách Chờ” hoặc “Thêm & Chạy Ngay”.
            </p>
            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
              Nạp Bài Mẫu Video 1
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-zinc-500 dark:text-zinc-400">
                  <th className="py-2 px-3 font-medium">Thứ tự</th>
                  <th className="py-2 px-3 font-medium">Bài viết / Chủ đề</th>
                  <th className="py-2 px-3 font-medium">Ưu tiên</th>
                  <th className="py-2 px-3 font-medium">Khâu hiện tại</th>
                  <th className="py-2 px-3 font-medium text-right">Tiến độ</th>
                  <th className="py-2 px-3 font-medium">Chi tiết trạng thái</th>
                  <th className="py-2 px-3 font-medium text-right">Điều khiển</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {filteredJobs.map((job) => {
                  const isSelected = job.jobId === selectedJobId;
                  const queuedPos = queuedIds.indexOf(job.jobId);
                  const canReorder = job.stage === 'queued';
                  const canRunSingle =
                    job.stage === 'queued' || job.stage === 'failed' || job.stage === 'cancelled';

                  return (
                    <tr
                      key={job.jobId}
                      onClick={() => onSelectJob(job.jobId)}
                      onDoubleClick={() =>
                        job.stage === 'completed' ? onWatchJob(job.jobId) : onInspectJob(job.jobId)
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        <span className="text-zinc-900 dark:text-zinc-200 font-semibold">
                          #{job.queueOrder}
                        </span>{' '}
                        <span className="text-[11px] text-zinc-400">({job.jobId})</span>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-zinc-900 dark:text-zinc-100 max-w-[160px] truncate">
                        {job.titleSlug !== 'threads_video'
                          ? job.titleSlug
                          : job.sourceUrl || 'Kịch bản thủ công'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label={`Độ ưu tiên tác vụ ${job.jobId}`}
                          disabled={ACTIVE_STAGES.has(job.stage) || job.stage === 'completed'}
                          value={job.priority}
                          onChange={(e) =>
                            onChangeJobPriority(job.jobId, e.target.value as TaskPriority)
                          }
                          className={`px-2 py-1 text-[11px] font-semibold rounded border bg-white dark:bg-zinc-900 disabled:opacity-70 ${
                            job.priority === 'high'
                              ? 'border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400'
                              : job.priority === 'low'
                              ? 'border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
                              : 'border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          <option value="high">Cao</option>
                          <option value="normal">Bình thường</option>
                          <option value="low">Thấp</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            job.stage === 'completed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : job.stage === 'failed'
                              ? 'text-red-600 dark:text-red-400'
                              : job.stage === 'awaiting_review'
                              ? 'text-amber-600 dark:text-amber-400'
                              : job.stage === 'queued'
                              ? 'text-zinc-500 dark:text-zinc-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {STAGE_LABELS_VI[job.stage]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                        {Math.round(job.progressPct)}%
                      </td>
                      <td
                        className={`py-2.5 px-3 max-w-[230px] ${
                          job.stage === 'failed'
                            ? 'text-red-600 dark:text-red-400 whitespace-normal break-words'
                            : 'text-zinc-600 dark:text-zinc-400 truncate'
                        }`}
                        title={job.statusDetail}
                      >
                        {job.statusDetail}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {canReorder && (
                            <>
                              <button
                                type="button"
                                disabled={queuedPos <= 0}
                                onClick={() => onMoveQueueJob(job.jobId, -1)}
                                title="Đẩy lên trước"
                                className="p-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={queuedPos === -1 || queuedPos >= queuedIds.length - 1}
                                onClick={() => onMoveQueueJob(job.jobId, 1)}
                                title="Đẩy xuống sau"
                                className="p-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          {canRunSingle && (
                            <button
                              type="button"
                              onClick={() => onRunJobNow(job.jobId)}
                              title={job.stage === 'queued' ? 'Thực thi ngay' : 'Thử chạy lại'}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white"
                            >
                              <Play className="w-3 h-3" />
                              {job.stage === 'queued' ? 'Chạy' : 'Thử lại'}
                            </button>
                          )}
                          {job.stage === 'awaiting_review' && (
                            <button
                              type="button"
                              onClick={() => onInspectJob(job.jobId)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white"
                            >
                              <Edit3 className="w-3 h-3" />
                              Duyệt
                            </button>
                          )}
                          {job.stage === 'completed' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onWatchJob(job.jobId)}
                                className="px-2 py-1 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                Xem MP4
                              </button>
                              <button
                                type="button"
                                onClick={() => onRunJobNow(job.jobId)}
                                title="Tạo lại video MP4"
                                className="px-2 py-1 text-[11px] font-medium rounded border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                              >
                                Tạo lại
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveJob(job.jobId)}
                            title="Xóa khỏi hàng đợi"
                            className="p-1 rounded text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
