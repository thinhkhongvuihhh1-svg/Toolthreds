import React from 'react';
import { Save } from 'lucide-react';
import { NumericInput } from './NumericInput';

interface ConcurrencySettingsProps {
  maxAiWorkers: number;
  maxTtsWorkers: number;
  maxRenderWorkers: number;
  ffmpegAvailable: boolean;
  geminiConfigured: boolean;
  onChangeWorkers: (patch: {
    maxAiWorkers?: number;
    maxTtsWorkers?: number;
    maxRenderWorkers?: number;
  }) => void;
  onSaveSettings: () => void;
}

export const ConcurrencySettings: React.FC<ConcurrencySettingsProps> = ({
  maxAiWorkers,
  maxTtsWorkers,
  maxRenderWorkers,
  ffmpegAvailable,
  geminiConfigured,
  onChangeWorkers,
  onSaveSettings,
}) => {
  return (
    <div className="space-y-4">
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Cấu Hình Đa Luồng & Bộ Mã Hóa MP4
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Điều chỉnh số tác vụ xử lý song song cho từng khâu chuẩn hóa kịch bản, tổng hợp giọng đọc và ghép video 1080×1920.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="block">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Luồng Chuẩn Hóa AI
            </span>
            <NumericInput
              ariaLabel="Luồng Chuẩn Hóa AI"
              min={1}
              max={8}
              step={1}
              integer
              fallback={3}
              showSteppers
              value={maxAiWorkers}
              onChange={(n) => onChangeWorkers({ maxAiWorkers: n })}
            />
          </div>
          <div className="block">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Luồng Tạo Voice TTS
            </span>
            <NumericInput
              ariaLabel="Luồng Tạo Voice TTS"
              min={1}
              max={8}
              step={1}
              integer
              fallback={2}
              showSteppers
              value={maxTtsWorkers}
              onChange={(n) => onChangeWorkers({ maxTtsWorkers: n })}
            />
          </div>
          <div className="block">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Luồng Ghép FFmpeg
            </span>
            <NumericInput
              ariaLabel="Luồng Ghép FFmpeg"
              min={1}
              max={4}
              step={1}
              integer
              fallback={2}
              showSteppers
              value={maxRenderWorkers}
              onChange={(n) => onChangeWorkers({ maxRenderWorkers: n })}
            />
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2">
            <span>FFmpeg 1080×1920: {ffmpegAvailable ? 'Sẵn sàng' : 'Chưa phát hiện'}</span>
            <span aria-hidden="true">·</span>
            <span>
              Gemini AI & TTS: {geminiConfigured ? 'Đã cấu hình qua Secrets' : 'Cần cấu hình GEMINI_API_KEY trong Settings > Secrets'}
            </span>
          </div>
          <button
            type="button"
            onClick={onSaveSettings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            Lưu Cấu Hình
          </button>
        </div>
      </section>
    </div>
  );
};
