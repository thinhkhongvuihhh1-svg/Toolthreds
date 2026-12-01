import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { VOICE_OPTIONS } from '../data/mediaCatalog';
import { STAGE_LABELS_VI, SegmentItem, VideoJob } from '../types/studio';

interface ScriptInspectorProps {
  jobs: VideoJob[];
  activeJob: VideoJob | null;
  selectedSegIdx: number;
  onSelectJob: (jobId: string) => void;
  onSelectSegIdx: (idx: number) => void;
  onUpdateSegment: (jobId: string, segIdx: number, patch: Partial<SegmentItem>) => void;
  onMoveSegment: (jobId: string, segIdx: number, delta: number) => void;
  onRenormalizeJob: (jobId: string) => Promise<void>;
  onApproveAndRender: (jobId: string) => void;
  onPreviewSegmentVoice: (text: string, voiceId: string) => Promise<void>;
}

export const ScriptInspector: React.FC<ScriptInspectorProps> = ({
  jobs,
  activeJob,
  selectedSegIdx,
  onSelectJob,
  onSelectSegIdx,
  onUpdateSegment,
  onMoveSegment,
  onRenormalizeJob,
  onApproveAndRender,
  onPreviewSegmentVoice,
}) => {
  const [normalizing, setNormalizing] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const jobsWithSegments = jobs.filter((j) => j.segments.length > 0);
  const currentSeg =
    activeJob && activeJob.segments[selectedSegIdx] ? activeJob.segments[selectedSegIdx] : null;

  const handleRenorm = async () => {
    if (!activeJob) return;
    setNormalizing(true);
    try {
      await onRenormalizeJob(activeJob.jobId);
    } finally {
      setNormalizing(false);
    }
  };

  const handlePreviewVoice = async () => {
    if (!currentSeg) return;
    const txt = currentSeg.spokenText.trim() || currentSeg.rawText.trim();
    if (!txt) return;
    setPreviewing(true);
    try {
      await onPreviewSegmentVoice(txt, currentSeg.voiceId || VOICE_OPTIONS[0].id);
    } finally {
      setPreviewing(false);
    }
  };

  const handleImageAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeJob || !currentSeg) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateSegment(activeJob.jobId, selectedSegIdx, { imageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Duyệt · Chỉnh Sửa Kịch Bản Trước Khi Xuất
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!activeJob || normalizing}
              onClick={handleRenorm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              {normalizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              Bung Lại Từ Viết Tắt
            </button>
            <button
              type="button"
              disabled={!activeJob}
              onClick={() => activeJob && onApproveAndRender(activeJob.jobId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Duyệt Xong · Xuất Video Ngay
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
            Đang kiểm tra Job:
          </span>
          <select
            value={activeJob?.jobId || ''}
            onChange={(e) => onSelectJob(e.target.value)}
            className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
          >
            {jobsWithSegments.length === 0 ? (
              <option value="">Chưa có Job nào có kịch bản</option>
            ) : (
              [...jobsWithSegments].reverse().map((j) => (
                <option key={j.jobId} value={j.jobId}>
                  #{j.jobId} · {j.titleSlug} ({STAGE_LABELS_VI[j.stage]})
                </option>
              ))
            )}
          </select>
        </div>
      </section>

      {/* Main Split Editor */}
      {!activeJob || !currentSeg ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Chưa có kịch bản để duyệt
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Hãy tạo video từ tab "Tạo Lô · Hàng Đợi" hoặc nạp Bài Mẫu Video 1 để chỉnh sửa từng bình luận.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Segment Order Table */}
          <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
            <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
              Thứ Tự Xuất Hiện ({activeJob.segments.length} đoạn)
            </h3>
            <div className="flex-1 overflow-y-auto max-h-[430px] border border-zinc-200 dark:border-zinc-800 rounded-lg divide-y divide-zinc-200 dark:divide-zinc-800">
              {activeJob.segments.map((seg, idx) => {
                const isSel = idx === selectedSegIdx;
                return (
                  <button
                    key={seg.segId}
                    type="button"
                    onClick={() => onSelectSegIdx(idx)}
                    className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition-colors ${
                      isSel
                        ? 'bg-blue-50/80 dark:bg-blue-950/40'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    } ${!seg.enabled ? 'opacity-50' : ''}`}
                  >
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0 mt-0.5">
                      {seg.enabled ? '✓' : '✕'} {seg.isRootPost ? 'Gốc' : `#${idx}`}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                        <span className="truncate">@{seg.username}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-zinc-500">♥ {seg.likes}</span>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
                        {seg.rawText}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2.5">
              <button
                type="button"
                disabled={selectedSegIdx <= 1}
                onClick={() => onMoveSegment(activeJob.jobId, selectedSegIdx, -1)}
                className="inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                Lên
              </button>
              <button
                type="button"
                disabled={selectedSegIdx === 0 || selectedSegIdx >= activeJob.segments.length - 1}
                onClick={() => onMoveSegment(activeJob.jobId, selectedSegIdx, 1)}
                className="inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                Xuống
              </button>
            </div>
          </div>

          {/* Right Segment Text & Voice Editor */}
          <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentSeg.enabled}
                  onChange={(e) =>
                    onUpdateSegment(activeJob.jobId, selectedSegIdx, { enabled: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
                />
                Đọc và hiển thị đoạn này trong video
              </label>
              <button
                type="button"
                disabled={previewing}
                onClick={handlePreviewVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
              >
                {previewing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                Nghe thử đoạn này
              </button>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Giọng đọc của đoạn này
              </span>
              <select
                value={currentSeg.voiceId || VOICE_OPTIONS[0].id}
                onChange={(e) =>
                  onUpdateSegment(activeJob.jobId, selectedSegIdx, { voiceId: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    [{v.badge}] {v.displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Lời đọc AI (Đã tự sửa từ viết tắt ko → không, đc → được)
              </span>
              <textarea
                rows={4}
                value={currentSeg.spokenText}
                onChange={(e) =>
                  onUpdateSegment(activeJob.jobId, selectedSegIdx, { spokenText: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Chữ hiển thị trên Thẻ Threads (Cập nhật trực tiếp sang bên phải)
              </span>
              <textarea
                rows={4}
                value={currentSeg.rawText}
                onChange={(e) =>
                  onUpdateSegment(activeJob.jobId, selectedSegIdx, { rawText: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>

            {/* Optional Meme/Chat Screenshot Attachment for Card + Vision OCR */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors">
                  <ImagePlus className="w-3.5 h-3.5" />
                  Đính kèm ảnh vào thẻ
                  <input type="file" accept="image/*" onChange={handleImageAttach} className="hidden" />
                </label>
                {currentSeg.imageDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSegment(activeJob.jobId, selectedSegIdx, { imageDataUrl: undefined })
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                  >
                    <X className="w-3.5 h-3.5" />
                    Bỏ ảnh
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedSegIdx <= 0}
                  onClick={() => onSelectSegIdx(Math.max(0, selectedSegIdx - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Đoạn trước
                </button>
                <button
                  type="button"
                  disabled={selectedSegIdx >= activeJob.segments.length - 1}
                  onClick={() =>
                    onSelectSegIdx(Math.min(activeJob.segments.length - 1, selectedSegIdx + 1))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                >
                  Đoạn tiếp
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
