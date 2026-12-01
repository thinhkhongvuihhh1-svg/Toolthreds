import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, Download, Film, Layout, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { MEDIA_ASSETS } from '../data/mediaCatalog';
import { formatMetric, renderThreadsCardPngBase64 } from '../lib/cardRenderer';
import { LayoutConfig, MediaConfig, SegmentItem, VideoJob } from '../types/studio';
import { NumericInput } from './NumericInput';

interface StagePreviewProps {
  layout: LayoutConfig;
  media: MediaConfig;
  previewSegment: SegmentItem;
  activeJob: VideoJob | null;
  activeTab: 'layout' | 'video';
  onTabChange: (tab: 'layout' | 'video') => void;
  onLayoutChange: (next: LayoutConfig) => void;
  onResetLayout: () => void;
  onRerenderJob?: (jobId: string) => void;
  onNotify: (msg: string, variant?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const StagePreview: React.FC<StagePreviewProps> = ({
  layout,
  media,
  previewSegment,
  activeJob,
  activeTab,
  onTabChange,
  onLayoutChange,
  onResetLayout,
  onRerenderJob,
  onNotify,
}) => {
  const [geomTab, setGeomTab] = useState<'card' | 'sub'>('card');
  const [selectedLayer, setSelectedLayer] = useState<'card' | 'sub'>('card');
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoLoadPct, setVideoLoadPct] = useState<number>(0);
  const [videoError, setVideoError] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    layer: 'card' | 'sub';
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  const bgAsset = useMemo(() => {
    const id = media.selectedBgIds[0] || 'bg_grid_3d';
    return MEDIA_ASSETS.find((a) => a.id === id) || MEDIA_ASSETS[0];
  }, [media.selectedBgIds]);

  const subAsset = useMemo(() => {
    const id = media.selectedSubIds[0] || 'sub_huh_cat';
    return MEDIA_ASSETS.find((a) => a.id === id) || MEDIA_ASSETS.find((a) => a.category === 'sub')!;
  }, [media.selectedSubIds]);

  const activeMp4Url = activeJob?.outputMp4Url || '';

  useEffect(() => {
    if (!activeMp4Url) {
      setVideoBlobUrl(null);
      setVideoError(null);
      setVideoLoading(false);
      setVideoLoadPct(0);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    const controller = new AbortController();

    setVideoLoading(true);
    setVideoLoadPct(0);
    setVideoError(null);
    setVideoBlobUrl(null);

    const fetchRangeChunk = async (start: number, end: number): Promise<Response> => {
      let lastRes: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(activeMp4Url, {
          credentials: 'same-origin',
          headers: { Range: `bytes=${start}-${end}` },
          signal: controller.signal,
        });
        lastRes = res;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (
          (ct.includes('text/html') ||
            res.status === 500 ||
            res.status === 502 ||
            res.status === 503 ||
            res.status === 504) &&
          attempt < 2
        ) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        break;
      }
      if (!lastRes) {
        throw new Error('Không nhận được phản hồi từ máy chủ video.');
      }
      return lastRes;
    };

    const fetchMp4Blob = async () => {
      const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB per HTTP request (safely under 32 MiB proxy limits)
      const chunks: ArrayBuffer[] = [];
      let offset = 0;
      let totalBytes = 0;

      while (true) {
        const res = await fetchRangeChunk(offset, offset + CHUNK_SIZE - 1);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) {
          throw new Error('Máy chủ vừa khởi động lại, hãy bấm Tạo lại MP4 ngay.');
        }

        if (res.status === 200) {
          const fullBuf = await res.arrayBuffer();
          if (fullBuf.byteLength < 1024) {
            throw new Error('File MP4 trống hoặc chưa hoàn tất.');
          }
          chunks.push(fullBuf);
          if (!cancelled) setVideoLoadPct(100);
          break;
        }

        if (res.status === 206) {
          const contentRange = res.headers.get('content-range') || '';
          const match = contentRange.match(/bytes\s+(\d+)-(\d+)\/(\d+)/i);
          const buf = await res.arrayBuffer();
          if (buf.byteLength === 0) break;
          chunks.push(buf);

          if (match) {
            const rangeEnd = Number(match[2]);
            totalBytes = Number(match[3]);
            offset = rangeEnd + 1;
          } else {
            offset += buf.byteLength;
          }

          if (totalBytes > 0 && !cancelled) {
            setVideoLoadPct(Math.min(99, Math.round((offset / totalBytes) * 100)));
          }

          if ((totalBytes > 0 && offset >= totalBytes) || (!totalBytes && buf.byteLength < CHUNK_SIZE)) {
            if (!cancelled) setVideoLoadPct(100);
            break;
          }
          continue;
        }

        throw new Error(
          res.status === 404
            ? 'File MP4 tạm thời trên máy chủ không còn tồn tại (hãy bấm Tạo lại MP4).'
            : `Không tải được video (HTTP ${res.status}).`
        );
      }

      const typedBlob = new Blob(chunks, { type: 'video/mp4' });
      if (typedBlob.size < 1024) {
        throw new Error('File MP4 trống hoặc chưa hoàn tất.');
      }

      const headBuf = await typedBlob.slice(0, 12).arrayBuffer();
      const headBytes = new Uint8Array(headBuf);
      const boxType = String.fromCharCode(
        headBytes[4] || 0,
        headBytes[5] || 0,
        headBytes[6] || 0,
        headBytes[7] || 0
      );
      if (boxType !== 'ftyp') {
        throw new Error('Dữ liệu video chưa sẵn sàng. Hãy bấm Tạo lại MP4 ngay.');
      }

      createdObjectUrl = URL.createObjectURL(typedBlob);
      if (!cancelled) {
        setVideoBlobUrl(createdObjectUrl);
        setVideoLoading(false);
      } else {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };

    void fetchMp4Blob().catch((err: unknown) => {
      if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
      setVideoLoading(false);
      setVideoError(err instanceof Error ? err.message : 'Không thể phát video MP4.');
    });

    return () => {
      cancelled = true;
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [activeMp4Url]);

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      const box = stageRef.current?.getBoundingClientRect();
      if (!drag || !box || box.width < 10 || box.height < 10) return;

      const dxPct = ((e.clientX - drag.startX) / box.width) * 100;
      const dyPct = ((e.clientY - drag.startY) / box.height) * 100;
      const nx = Math.round(Math.max(5, Math.min(95, drag.origXPct + dxPct)) * 10) / 10;
      const ny = Math.round(Math.max(5, Math.min(95, drag.origYPct + dyPct)) * 10) / 10;

      if (drag.layer === 'card') {
        onLayoutChange({ ...layout, cardXPct: nx, cardYPct: ny });
      } else {
        onLayoutChange({ ...layout, subXPct: nx, subYPct: ny });
      }
    };

    const handleUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [layout, onLayoutChange]);

  const startDrag = (layer: 'card' | 'sub', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedLayer(layer);
    setGeomTab(layer);
    dragStateRef.current = {
      layer,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: layer === 'card' ? layout.cardXPct : layout.subXPct,
      origYPct: layer === 'card' ? layout.cardYPct : layout.subYPct,
    };
  };

  const handleWheel = (e: React.WheelEvent) => {
    const step = e.deltaY < 0 ? 3 : -3;
    if (selectedLayer === 'sub' && layout.subEnabled) {
      onLayoutChange({
        ...layout,
        subWPct: Math.round(Math.max(25, Math.min(100, layout.subWPct + step)) * 10) / 10,
        subHPct: Math.round(Math.max(12, Math.min(65, layout.subHPct + step * 0.5)) * 10) / 10,
      });
    } else {
      onLayoutChange({
        ...layout,
        cardScalePct: Math.round(Math.max(55, Math.min(122, layout.cardScalePct + step)) * 10) / 10,
      });
    }
  };

  const handleExportSnapshot = async () => {
    try {
      const b64 = await renderThreadsCardPngBase64(previewSegment, layout, 920);
      const link = document.createElement('a');
      link.href = `data:image/png;base64,${b64}`;
      link.download = `threads_card_${previewSegment.segId}.png`;
      link.click();
      onNotify('Đã tải xuống ảnh PNG thẻ bình luận chuẩn 920px.', 'success');
    } catch {
      onNotify('Không thể chụp ảnh thẻ.', 'error');
    }
  };

  const cardWidthPct = Math.min(96, Math.max(40, (880 / 1080) * layout.cardScalePct));

  return (
    <aside className="flex flex-col h-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
          Sân Khấu 9:16 · 1080p
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportSnapshot}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Chụp thẻ
          </button>
          <button
            type="button"
            onClick={onResetLayout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Đặt lại
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="px-3 pt-2.5">
        <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg">
          <button
            type="button"
            onClick={() => onTabChange('layout')}
            className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'layout'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Layout className="w-3.5 h-3.5" />
            Bố Cục Kéo-Thả
          </button>
          <button
            type="button"
            onClick={() => onTabChange('video')}
            className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'video'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            Xem Thành Phẩm
          </button>
        </div>
      </div>

      {/* Stage Viewport */}
      <div className="flex-1 min-h-0 p-3 flex items-center justify-center bg-zinc-50 dark:bg-zinc-950/60">
        {activeTab === 'layout' ? (
          <div
            ref={stageRef}
            onWheel={handleWheel}
            className="relative h-full max-h-[500px] aspect-[9/16] bg-black rounded-lg overflow-hidden border border-zinc-300 dark:border-zinc-700 select-none shadow-sm"
          >
            {/* Background 9:16 loop */}
            <video
              key={bgAsset.url}
              src={bgAsset.url}
              autoPlay
              loop
              muted
              playsInline
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />

            {/* Secondary Meme / Gameplay Video Layer */}
            {layout.subEnabled && (
              <div
                onPointerDown={(e) => startDrag('sub', e)}
                style={{
                  left: `${layout.subXPct}%`,
                  top: `${layout.subYPct}%`,
                  width: `${layout.subWPct}%`,
                  height: `${layout.subHPct}%`,
                  borderRadius: `${Math.round(layout.subRadiusPx * 0.35)}px`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 overflow-hidden cursor-move group ${
                  selectedLayer === 'sub'
                    ? 'ring-2 ring-blue-500'
                    : 'ring-1 ring-white/30 hover:ring-blue-400'
                }`}
              >
                <video
                  key={subAsset.url}
                  src={subAsset.url}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className={`w-full h-full pointer-events-none ${
                    layout.subFit === 'contain' ? 'object-contain bg-black' : 'object-cover'
                  }`}
                />
                <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-black/55 text-[10px] text-white/90 text-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                  Video phụ · Kéo thả hoặc lăn chuột
                </div>
              </div>
            )}

            {/* Pixel-Accurate Threads Comment Card */}
            <div
              onPointerDown={(e) => startDrag('card', e)}
              style={{
                left: `${layout.cardXPct}%`,
                top: `${layout.cardYPct}%`,
                width: `${cardWidthPct}%`,
                borderRadius: `${Math.round(layout.cardRadiusPx * 0.35)}px`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-move transition-shadow ${
                layout.cardTheme === 'dark'
                  ? 'bg-zinc-900 text-zinc-100 border border-zinc-700'
                  : 'bg-white text-zinc-900 border border-zinc-200'
              } ${selectedLayer === 'card' ? 'ring-2 ring-blue-500' : 'hover:ring-1 hover:ring-blue-400'}`}
            >
              <div className="p-2.5">
                {/* Card Header */}
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="w-5 h-5 rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {(previewSegment.username[0] || 'T').toUpperCase()}
                    </div>
                    {layout.hideUsername ? (
                      <span className="h-2.5 w-16 rounded-full bg-zinc-400/50 inline-block" />
                    ) : (
                      <span className="text-[11px] font-semibold truncate">
                        {previewSegment.username}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold italic tracking-tight shrink-0 opacity-90">
                    @ threads
                  </span>
                </div>

                {/* Body text */}
                <p className="text-[10.5px] leading-[1.38] whitespace-pre-wrap break-words">
                  {previewSegment.rawText}
                </p>

                {previewSegment.imageDataUrl && (
                  <img
                    src={previewSegment.imageDataUrl}
                    alt="Đính kèm"
                    className="mt-1.5 w-full max-h-24 object-cover rounded"
                  />
                )}

                {/* Action counts */}
                <div className="mt-2 flex items-center gap-3 text-[9.5px] opacity-75 tabular-nums">
                  <span>♡ {formatMetric(previewSegment.likes)}</span>
                  <span>💬 {formatMetric(previewSegment.replies)}</span>
                  <span>↻ {formatMetric(previewSegment.reposts)}</span>
                </div>
              </div>
            </div>
          </div>
        ) : activeJob?.outputMp4Url ? (
          <div className="flex flex-col items-center gap-2.5 w-full justify-center">
            {videoLoading || (!videoError && !videoBlobUrl) ? (
              <div className="w-full max-w-[260px] aspect-[9/16] rounded-lg bg-zinc-900 border border-zinc-700 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                <span>
                  {videoLoadPct > 0 ? `Đang tải video MP4 (${videoLoadPct}%)...` : 'Đang tải video MP4...'}
                </span>
              </div>
            ) : videoError ? (
              <div className="w-full max-w-[260px] aspect-[9/16] rounded-lg bg-zinc-900 border border-amber-800/70 p-4 flex flex-col items-center justify-center text-center gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-400" />
                <p className="text-xs text-zinc-300 leading-relaxed">{videoError}</p>
                {onRerenderJob && (
                  <button
                    type="button"
                    onClick={() => onRerenderJob(activeJob.jobId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tạo lại MP4 ngay
                  </button>
                )}
              </div>
            ) : (
              <video
                key={videoBlobUrl!}
                src={videoBlobUrl!}
                controls
                playsInline
                preload="auto"
                onError={() =>
                  setVideoError('Trình duyệt không giải mã được video. Hãy bấm Tạo lại MP4.')
                }
                className="w-full max-w-[260px] aspect-[9/16] rounded-lg bg-black border border-zinc-300 dark:border-zinc-700"
              />
            )}
            {!videoError && videoBlobUrl && (
              <a
                href={videoBlobUrl}
                download={activeJob.outputFilename || `${activeJob.titleSlug}.mp4`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Tải xuống {activeJob.outputFilename || 'MP4'}
              </a>
            )}
          </div>
        ) : (
          <div className="text-center px-6 py-10 max-w-xs">
            <Film className="w-8 h-8 mx-auto mb-2 text-zinc-400" />
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Chưa có video thành phẩm
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Hoàn tất xuất MP4 từ Hàng Đợi hoặc Duyệt Kịch Bản để xem trực tiếp tại đây.
            </p>
          </div>
        )}
      </div>

      {/* Geometry Controls */}
      <div className="border-t border-zinc-200 dark:border-zinc-800 p-3 bg-white dark:bg-zinc-900">
        <div className="flex gap-2 mb-2.5 border-b border-zinc-200 dark:border-zinc-800 pb-2">
          <button
            type="button"
            onClick={() => setGeomTab('card')}
            className={`text-xs font-medium pb-1 border-b-2 transition-colors ${
              geomTab === 'card'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Thẻ bình luận
          </button>
          <button
            type="button"
            onClick={() => setGeomTab('sub')}
            className={`text-xs font-medium pb-1 border-b-2 transition-colors ${
              geomTab === 'sub'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Video phụ
          </button>
        </div>

        {geomTab === 'card' ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">X %</span>
                <NumericInput
                  ariaLabel="Thẻ X %"
                  step={1}
                  min={5}
                  max={95}
                  fallback={50}
                  value={layout.cardXPct}
                  onChange={(n) => onLayoutChange({ ...layout, cardXPct: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Y %</span>
                <NumericInput
                  ariaLabel="Thẻ Y %"
                  step={1}
                  min={5}
                  max={95}
                  fallback={28}
                  value={layout.cardYPct}
                  onChange={(n) => onLayoutChange({ ...layout, cardYPct: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Cỡ %</span>
                <NumericInput
                  ariaLabel="Thẻ Cỡ %"
                  step={2}
                  min={55}
                  max={122}
                  fallback={108}
                  value={layout.cardScalePct}
                  onChange={(n) => onLayoutChange({ ...layout, cardScalePct: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Bo góc (px)</span>
                <NumericInput
                  ariaLabel="Thẻ Bo góc"
                  step={2}
                  min={0}
                  max={48}
                  integer
                  fallback={0}
                  value={layout.cardRadiusPx}
                  onChange={(n) => onLayoutChange({ ...layout, cardRadiusPx: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Nền thẻ</span>
                <select
                  value={layout.cardTheme}
                  onChange={(e) =>
                    onLayoutChange({
                      ...layout,
                      cardTheme: e.target.value === 'dark' ? 'dark' : 'light',
                    })
                  }
                  className="mt-0.5 w-full px-2 py-1 text-xs rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="light">Trắng (Chuẩn Threads)</option>
                  <option value="dark">Tối (Dark Card)</option>
                </select>
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-4 gap-2">
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">X %</span>
                <NumericInput
                  ariaLabel="Video phụ X %"
                  step={1}
                  min={5}
                  max={95}
                  fallback={50}
                  value={layout.subXPct}
                  onChange={(n) => onLayoutChange({ ...layout, subXPct: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Y %</span>
                <NumericInput
                  ariaLabel="Video phụ Y %"
                  step={1}
                  min={5}
                  max={95}
                  fallback={64}
                  value={layout.subYPct}
                  onChange={(n) => onLayoutChange({ ...layout, subYPct: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Rộng %</span>
                <NumericInput
                  ariaLabel="Video phụ Rộng %"
                  step={2}
                  min={25}
                  max={100}
                  fallback={86}
                  value={layout.subWPct}
                  onChange={(n) => onLayoutChange({ ...layout, subWPct: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Cao %</span>
                <NumericInput
                  ariaLabel="Video phụ Cao %"
                  step={2}
                  min={12}
                  max={65}
                  fallback={26}
                  value={layout.subHPct}
                  onChange={(n) => onLayoutChange({ ...layout, subHPct: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Bo góc (px)</span>
                <NumericInput
                  ariaLabel="Video phụ Bo góc"
                  step={2}
                  min={0}
                  max={48}
                  integer
                  fallback={0}
                  value={layout.subRadiusPx}
                  onChange={(n) => onLayoutChange({ ...layout, subRadiusPx: n })}
                  className="mt-0.5 w-full px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Tỉ lệ khung</span>
                <select
                  value={layout.subFit}
                  onChange={(e) =>
                    onLayoutChange({
                      ...layout,
                      subFit: e.target.value === 'contain' ? 'contain' : 'cover',
                    })
                  }
                  className="mt-0.5 w-full px-2 py-1 text-xs rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="cover">Lấp đầy khung (Cover)</option>
                  <option value="contain">Vừa khít khung (Contain)</option>
                </select>
              </label>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
