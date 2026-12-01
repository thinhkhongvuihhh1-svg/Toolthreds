import React, { useState } from 'react';
import { Loader2, Volume2 } from 'lucide-react';
import { VOICE_OPTIONS } from '../data/mediaCatalog';
import { VoiceAssignMode } from '../types/studio';

interface VoiceStudioProps {
  selectedVoices: string[];
  onSelectedVoicesChange: (voices: string[]) => void;
  voiceAssignMode: VoiceAssignMode;
  onVoiceAssignModeChange: (mode: VoiceAssignMode) => void;
  voiceSpeed: number;
  onAuditionVoice: (text: string, voiceId: string) => Promise<void>;
}

export const VoiceStudio: React.FC<VoiceStudioProps> = ({
  selectedVoices,
  onSelectedVoicesChange,
  voiceAssignMode,
  onVoiceAssignModeChange,
  voiceSpeed,
  onAuditionVoice,
}) => {
  const [auditionVoiceId, setAuditionVoiceId] = useState(VOICE_OPTIONS[0].id);
  const [auditionText, setAuditionText] = useState(
    'Có ai thích từ nức nở trong tiếng Việt giống mình không, nghe vừa sâu lắng vừa da diết.'
  );
  const [loading, setLoading] = useState(false);

  const handlePlay = async () => {
    setLoading(true);
    try {
      await onAuditionVoice(auditionText, auditionVoiceId);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceInPool = (id: string) => {
    if (selectedVoices.includes(id)) {
      if (selectedVoices.length <= 1) return;
      onSelectedVoicesChange(selectedVoices.filter((v) => v !== id));
    } else {
      onSelectedVoicesChange([...selectedVoices, id]);
    }
  };

  return (
    <div className="space-y-4">
      {/* Audition Card */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Nghe Thử Giọng Đọc AI (Gemini 3.8 TTS · Tiếng Việt Tự Nhiên)
          </h2>
          <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            Tốc độ {voiceSpeed.toFixed(2)}x
          </span>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Chọn giọng nghe thử
          </span>
          <select
            value={auditionVoiceId}
            onChange={(e) => setAuditionVoiceId(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                [{v.badge}] {v.displayName}
              </option>
            ))}
          </select>
        </label>

        <div className="flex gap-2">
          <input
            type="text"
            value={auditionText}
            onChange={(e) => setAuditionText(e.target.value)}
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            disabled={loading}
            onClick={handlePlay}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
            Nghe thử
          </button>
        </div>
      </section>

      {/* Multi-Voice Pool Selection */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Bộ Giọng Phối Hợp Trong Video (Đọc Đa Giọng Tự Nhiên)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Tích chọn nhiều giọng để mỗi bình luận trong video Threads có một giọng đọc riêng.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
            Đang chọn {selectedVoices.length} giọng
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {VOICE_OPTIONS.map((v) => {
            const active = selectedVoices.includes(v.id);
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => toggleVoiceInPool(v.id)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {v.displayName}
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                    {active ? 'Đã chọn' : 'Bấm để chọn'}
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  {v.persona}
                </p>
              </button>
            );
          })}
        </div>

        <label className="block pt-2">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Cách phối giọng giữa các thẻ bình luận
          </span>
          <select
            value={voiceAssignMode}
            onChange={(e) => onVoiceAssignModeChange(e.target.value as VoiceAssignMode)}
            className="mt-1 w-full max-w-md px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
          >
            <option value="random">Ngẫu nhiên đổi giọng mỗi bình luận</option>
            <option value="round_robin">Luân phiên theo vòng lặp</option>
            <option value="single">Giữ 1 giọng duy nhất (Hợp kể chuyện)</option>
          </select>
        </label>
      </section>
    </div>
  );
};
