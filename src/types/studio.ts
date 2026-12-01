export type CommentMode =
  | 'top_likes_with_author'
  | 'top_likes_no_author'
  | 'author_only';

export type VoiceAssignMode = 'random' | 'round_robin' | 'single';

export type JobStage =
  | 'queued'
  | 'scraping'
  | 'normalizing'
  | 'awaiting_review'
  | 'synthesizing'
  | 'rendering'
  | 'completed'
  | 'failed'
  | 'cancelled';

export const STAGE_LABELS_VI: Record<JobStage, string> = {
  queued: 'Chờ xử lý',
  scraping: 'Đang lấy bài Threads',
  normalizing: 'Chuẩn hóa từ viết tắt',
  awaiting_review: 'Chờ duyệt nội dung',
  synthesizing: 'Đang tạo giọng & thẻ',
  rendering: 'Đang ghép MP4',
  completed: 'Hoàn tất',
  failed: 'Lỗi',
  cancelled: 'Đã dừng',
};

export interface LayoutConfig {
  cardXPct: number;
  cardYPct: number;
  cardScalePct: number;
  cardRadiusPx: number;
  cardTheme: 'light' | 'dark';
  hideUsername: boolean;

  subEnabled: boolean;
  subXPct: number;
  subYPct: number;
  subWPct: number;
  subHPct: number;
  subRadiusPx: number;
  subFit: 'cover' | 'contain';
}

export interface MediaConfig {
  selectedBgIds: string[];
  selectedSubIds: string[];
  selectedBgmIds: string[];
  selectedSfxIds: string[];
  bgmEnabled: boolean;
  bgmVolumePct: number;
  sfxEnabled: boolean;
  sfxVolumePct: number;
}

export interface PresetProfile {
  id: string;
  name: string;
  commentMode: CommentMode;
  maxComments: number;
  voiceSpeed: number;
  voiceAssignMode: VoiceAssignMode;
  selectedVoices: string[];
  layout: LayoutConfig;
  media: MediaConfig;
}

export interface VoiceOption {
  id: string;
  prebuiltName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  displayName: string;
  persona: string;
  stylePrompt: string;
  badge: string;
}

export interface SegmentItem {
  segId: string;
  isRootPost: boolean;
  username: string;
  avatarUrl?: string;
  rawText: string;
  spokenText: string;
  imageDataUrl?: string;
  likes: number;
  replies: number;
  reposts: number;
  enabled: boolean;
  voiceId: string;
  audioBase64?: string;
  durationSec: number;
  startSec: number;
  endSec: number;
}

export type TaskPriority = 'high' | 'normal' | 'low';

export type QueueExecutionMode = 'priority' | 'fifo';

export const TASK_PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  high: 3,
  normal: 2,
  low: 1,
};

export const TASK_PRIORITY_LABELS_VI: Record<TaskPriority, string> = {
  high: 'Cao',
  normal: 'Bình thường',
  low: 'Thấp',
};

export interface VideoJob {
  jobId: string;
  sourceUrl: string;
  manualScript: string;
  titleSlug: string;
  createdAt: string;
  priority: TaskPriority;
  queueOrder: number;

  requireReview: boolean;
  commentMode: CommentMode;
  maxComments: number;
  voiceSpeed: number;
  voiceAssignMode: VoiceAssignMode;
  selectedVoices: string[];
  layout: LayoutConfig;
  media: MediaConfig;

  stage: JobStage;
  progressPct: number;
  statusDetail: string;
  errorMessage?: string;
  outputMp4Url?: string;
  outputFilename?: string;
  totalDurationSec: number;
  segments: SegmentItem[];
}

export interface MediaAsset {
  id: string;
  name: string;
  category: 'bg' | 'sub' | 'bgm' | 'sfx';
  url: string;
  tag: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

export interface CloudNote {
  id: string;
  title: string;
  content: string;
  modifiedTime?: string;
}

