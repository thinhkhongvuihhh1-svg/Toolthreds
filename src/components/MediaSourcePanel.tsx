import React, { useRef, useState } from 'react';
import { Music, Pause, Play, Save, Sparkles, Video } from 'lucide-react';
import { MEDIA_ASSETS } from '../data/mediaCatalog';
import { MediaConfig } from '../types/studio';

interface MediaSourcePanelProps {
  media: MediaConfig;
  subEnabled: boolean;
  onMediaChange: (next: MediaConfig) => void;
  onSubEnabledChange: (enabled: boolean) => void;
  onSavePreset: (name: string) => void;
}

export const MediaSourcePanel: React.FC<MediaSourcePanelProps> = ({
  media,
  subEnabled,
  onMediaChange,
  onSubEnabledChange,
  onSavePreset,
}) => {
  const [presetName, setPresetName] = useState('');
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const bgList = MEDIA_ASSETS.filter((a) => a.category === 'bg');
  const subList = MEDIA_ASSETS.filter((a) => a.category === 'sub');
  const bgmList = MEDIA_ASSETS.filter((a) => a.category === 'bgm');
  const sfxList = MEDIA_ASSETS.filter((a) => a.category === 'sfx');

  const toggleId = (key: keyof Pick<MediaConfig, 'selectedBgIds' | 'selectedSubIds' | 'selectedBgmIds' | 'selectedSfxIds'>, id: string) => {
    const curr = media[key];
    const exists = curr.includes(id);
    if (exists && curr.length <= 1 && key === 'selectedBgIds') return;
    const next = exists ? curr.filter((x) => x !== id) : [...curr, id];
    onMediaChange({ ...media, [key]: next });
  };

  const toggleAudioPreview = (id: string, url: string) => {
    if (playingAudioId === id) {
      audioRef.current?.pause();
      setPlayingAudioId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audio.volume = 0.7;
    audio.onended = () => setPlayingAudioId(null);
    audio.play().catch(() => {});
    audioRef.current = audio;
    setPlayingAudioId(id);
  };

  const handleSave = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName('');
  };

  return (
    <div className="space-y-4">
      {/* Save Preset Bar */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Nguồn Video & Âm Thanh (Tự Chọn Ngẫu Nhiên & Lặp Đủ Thời Lượng)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Bấm chọn các video nền, video phụ meme/gameplay, nhạc nền và hiệu ứng muốn dùng trong lô xuất.
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Đặt tên Preset mới (VD: Kênh Tâm Sự Đêm Khuya)..."
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100"
          />
          <button
            type="button"
            disabled={!presetName.trim()}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Lưu Thành Preset Mới
          </button>
        </div>
      </section>

      {/* 9:16 Backgrounds */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5 text-zinc-500" />
            Video Nền 9:16 ({media.selectedBgIds.length}/{bgList.length} đang chọn)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
          {bgList.map((item) => {
            const active = media.selectedBgIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleId('selectedBgIds', item.id)}
                className={`group text-left rounded-lg overflow-hidden border transition-colors ${
                  active
                    ? 'border-blue-500 ring-1 ring-blue-500'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                }`}
              >
                <div className="aspect-[9/16] bg-black relative overflow-hidden">
                  <video
                    src={item.url}
                    muted
                    loop
                    playsInline
                    onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                    onMouseLeave={(e) => e.currentTarget.pause()}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-2 bg-white dark:bg-zinc-900">
                  <p className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
                    {item.name}
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    {item.tag} · {active ? 'Đang bật' : 'Tắt'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sub Videos */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={subEnabled}
              onChange={(e) => onSubEnabledChange(e.target.checked)}
              className="w-4 h-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
            />
            Bật Video Phụ (Meme / Anime / Gameplay tắt tiếng gốc)
          </label>
          <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            Đã chọn {media.selectedSubIds.length}/{subList.length}
          </span>
        </div>

        <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 ${!subEnabled ? 'opacity-45 pointer-events-none' : ''}`}>
          {subList.map((item) => {
            const active = media.selectedSubIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleId('selectedSubIds', item.id)}
                className={`text-left rounded-lg overflow-hidden border transition-colors ${
                  active
                    ? 'border-blue-500 ring-1 ring-blue-500'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                }`}
              >
                <div className="aspect-video bg-black overflow-hidden">
                  <video
                    src={item.url}
                    muted
                    loop
                    playsInline
                    onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                    onMouseLeave={(e) => e.currentTarget.pause()}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-2 bg-white dark:bg-zinc-900">
                  <p className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
                    {item.name}
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    {item.tag} · {active ? 'Đã chọn' : 'Bỏ'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* BGM & SFX Mixing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* BGM */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={media.bgmEnabled}
                onChange={(e) => onMediaChange({ ...media, bgmEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
              />
              Bật Nhạc Nền (BGM)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                value={media.bgmVolumePct}
                onChange={(e) => onMediaChange({ ...media, bgmVolumePct: Number(e.target.value) })}
                className="w-24 accent-blue-600"
              />
              <span className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300 w-9 text-right">
                {media.bgmVolumePct}%
              </span>
            </div>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg max-h-60 overflow-y-auto">
            {bgmList.map((item) => {
              const active = media.selectedBgmIds.includes(item.id);
              const playing = playingAudioId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                >
                  <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleId('selectedBgmIds', item.id)}
                      className="w-3.5 h-3.5 rounded border-zinc-300 text-blue-600"
                    />
                    <Music className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate text-zinc-800 dark:text-zinc-200">{item.name}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => toggleAudioPreview(item.id, item.url)}
                    className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300"
                    title="Nghe thử nhạc nền"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* SFX */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={media.sfxEnabled}
                onChange={(e) => onMediaChange({ ...media, sfxEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
              />
              Bật Hiệu Ứng Chuyển Cảnh (SFX)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                value={media.sfxVolumePct}
                onChange={(e) => onMediaChange({ ...media, sfxVolumePct: Number(e.target.value) })}
                className="w-24 accent-blue-600"
              />
              <span className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300 w-9 text-right">
                {media.sfxVolumePct}%
              </span>
            </div>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg max-h-60 overflow-y-auto">
            {sfxList.map((item) => {
              const active = media.selectedSfxIds.includes(item.id);
              const playing = playingAudioId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                >
                  <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleId('selectedSfxIds', item.id)}
                      className="w-3.5 h-3.5 rounded border-zinc-300 text-blue-600"
                    />
                    <Sparkles className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate text-zinc-800 dark:text-zinc-200">{item.name}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => toggleAudioPreview(item.id, item.url)}
                    className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300"
                    title="Nghe thử hiệu ứng"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
