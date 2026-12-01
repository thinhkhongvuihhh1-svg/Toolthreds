import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CommentMode,
  LayoutConfig,
  MediaConfig,
  PresetProfile,
  QueueExecutionMode,
  SegmentItem,
  TaskPriority,
  VideoJob,
  VoiceAssignMode,
} from '../types/studio';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface WorkspaceSnapshot {
  inputMode: 'urls' | 'manual';
  batchInput: string;
  commentMode: CommentMode;
  maxComments: number;
  voiceSpeed: number;
  voiceAssignMode: VoiceAssignMode;
  selectedVoices: string[];
  requireReview: boolean;
  newTaskPriority: TaskPriority;
  queueExecutionMode: QueueExecutionMode;
  maxAiWorkers: number;
  maxTtsWorkers: number;
  maxRenderWorkers: number;
  darkMode: boolean;
  selectedPresetId: string;
  layout: LayoutConfig;
  media: MediaConfig;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function sanitizeId(raw: string, fallback = 'item'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned || fallback;
}

function sanitizeLayout(l: LayoutConfig): LayoutConfig {
  return {
    cardXPct: clamp(Number(l.cardXPct ?? 50), 0, 100),
    cardYPct: clamp(Number(l.cardYPct ?? 27), 0, 100),
    cardScalePct: clamp(Number(l.cardScalePct ?? 88), 20, 150),
    cardRadiusPx: clamp(Number(l.cardRadiusPx ?? 24), 0, 80),
    cardTheme: l.cardTheme === 'dark' ? 'dark' : 'light',
    hideUsername: Boolean(l.hideUsername),
    subEnabled: Boolean(l.subEnabled),
    subXPct: clamp(Number(l.subXPct ?? 50), 0, 100),
    subYPct: clamp(Number(l.subYPct ?? 74), 0, 100),
    subWPct: clamp(Number(l.subWPct ?? 86), 10, 100),
    subHPct: clamp(Number(l.subHPct ?? 32), 10, 100),
    subRadiusPx: clamp(Number(l.subRadiusPx ?? 20), 0, 80),
    subFit: l.subFit === 'contain' ? 'contain' : 'cover',
  };
}

function sanitizeMedia(m: MediaConfig): MediaConfig {
  const strList = (arr: unknown): string[] =>
    Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string').slice(0, 20) : [];
  return {
    selectedBgIds: strList(m.selectedBgIds),
    selectedSubIds: strList(m.selectedSubIds),
    selectedBgmIds: strList(m.selectedBgmIds),
    selectedSfxIds: strList(m.selectedSfxIds),
    bgmEnabled: Boolean(m.bgmEnabled),
    bgmVolumePct: clamp(Number(m.bgmVolumePct ?? 25), 0, 100),
    sfxEnabled: Boolean(m.sfxEnabled),
    sfxVolumePct: clamp(Number(m.sfxVolumePct ?? 70), 0, 100),
  };
}

export function sanitizeWorkspace(w: WorkspaceSnapshot): WorkspaceSnapshot {
  const voices = Array.isArray(w.selectedVoices)
    ? w.selectedVoices.filter((v): v is string => typeof v === 'string').slice(0, 15)
    : [];
  return {
    inputMode: w.inputMode === 'manual' ? 'manual' : 'urls',
    batchInput: String(w.batchInput || '').slice(0, 30000),
    commentMode:
      w.commentMode === 'top_likes_no_author' || w.commentMode === 'author_only'
        ? w.commentMode
        : 'top_likes_with_author',
    maxComments: Math.round(clamp(Number(w.maxComments ?? 6), 1, 20)),
    voiceSpeed: Number(clamp(Number(w.voiceSpeed ?? 1.2), 0.5, 2.5).toFixed(2)),
    voiceAssignMode:
      w.voiceAssignMode === 'round_robin' || w.voiceAssignMode === 'single'
        ? w.voiceAssignMode
        : 'random',
    selectedVoices: voices,
    requireReview: Boolean(w.requireReview),
    newTaskPriority:
      w.newTaskPriority === 'high' || w.newTaskPriority === 'low' ? w.newTaskPriority : 'normal',
    queueExecutionMode: w.queueExecutionMode === 'fifo' ? 'fifo' : 'priority',
    maxAiWorkers: Math.round(clamp(Number(w.maxAiWorkers ?? 3), 1, 8)),
    maxTtsWorkers: Math.round(clamp(Number(w.maxTtsWorkers ?? 2), 1, 8)),
    maxRenderWorkers: Math.round(clamp(Number(w.maxRenderWorkers ?? 2), 1, 4)),
    darkMode: Boolean(w.darkMode),
    selectedPresetId: sanitizeId(w.selectedPresetId || 'preset_classic_sweet', 'preset_classic_sweet'),
    layout: sanitizeLayout(w.layout),
    media: sanitizeMedia(w.media),
  };
}

function sanitizeSegmentsForCloud(segments: SegmentItem[]): Array<Record<string, unknown>> {
  return (Array.isArray(segments) ? segments : []).slice(0, 30).map((s, idx) => {
    const cleanAvatar =
      typeof s.avatarUrl === 'string' && s.avatarUrl.startsWith('http')
        ? s.avatarUrl.slice(0, 500)
        : '';
    return {
      segId: String(s.segId || `seg_${idx}`).slice(0, 64),
      isRootPost: Boolean(s.isRootPost),
      username: String(s.username || 'threads_user').slice(0, 80),
      avatarUrl: cleanAvatar,
      rawText: String(s.rawText || '').slice(0, 4000),
      spokenText: String(s.spokenText || '').slice(0, 4000),
      likes: Math.round(clamp(Number(s.likes) || 0, 0, 1000000000)),
      replies: Math.round(clamp(Number(s.replies) || 0, 0, 1000000000)),
      reposts: Math.round(clamp(Number(s.reposts) || 0, 0, 1000000000)),
      enabled: Boolean(s.enabled),
      voiceId: String(s.voiceId || 'vi_kore_sweet').slice(0, 64),
      durationSec: Number(clamp(Number(s.durationSec) || 0, 0, 36000).toFixed(3)),
      startSec: Number(clamp(Number(s.startSec) || 0, 0, 36000).toFixed(3)),
      endSec: Number(clamp(Number(s.endSec) || 0, 0, 36000).toFixed(3)),
    };
  });
}

export interface LoadedCloudState {
  hasWorkspaceDoc: boolean;
  workspace: WorkspaceSnapshot | null;
  presets: PresetProfile[];
  projects: VideoJob[];
}

export async function loadUserCloudData(user: User): Promise<LoadedCloudState> {
  const userPath = `users/${user.uid}`;
  const presetsPath = `users/${user.uid}/presets`;
  const projectsPath = `users/${user.uid}/projects`;

  let workspace: WorkspaceSnapshot | null = null;
  let hasWorkspaceDoc = false;

  try {
    const userSnap = await getDocFromServer(doc(db, 'users', user.uid));
    if (userSnap.exists()) {
      hasWorkspaceDoc = true;
      const data = userSnap.data();
      if (data?.workspace && typeof data.workspace === 'object') {
        workspace = sanitizeWorkspace(data.workspace as WorkspaceSnapshot);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const presets: PresetProfile[] = [];
  try {
    const q = query(collection(db, 'users', user.uid, 'presets'), where('ownerId', '==', user.uid));
    const snap = await getDocsFromServer(q);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d && typeof d.name === 'string') {
        presets.push({
          id: sanitizeId(String(d.id || docSnap.id)),
          name: d.name.slice(0, 120),
          commentMode:
            d.commentMode === 'top_likes_no_author' || d.commentMode === 'author_only'
              ? d.commentMode
              : 'top_likes_with_author',
          maxComments: Math.round(clamp(Number(d.maxComments ?? 6), 1, 20)),
          voiceSpeed: Number(clamp(Number(d.voiceSpeed ?? 1.2), 0.5, 2.5).toFixed(2)),
          voiceAssignMode:
            d.voiceAssignMode === 'round_robin' || d.voiceAssignMode === 'single'
              ? d.voiceAssignMode
              : 'random',
          selectedVoices: Array.isArray(d.selectedVoices)
            ? d.selectedVoices.filter((v: unknown): v is string => typeof v === 'string').slice(0, 15)
            : ['vi_kore_sweet'],
          layout: sanitizeLayout(d.layout as LayoutConfig),
          media: sanitizeMedia(d.media as MediaConfig),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, presetsPath);
  }

  const projects: VideoJob[] = [];
  const activeInterruptedStages = new Set(['scraping', 'normalizing', 'synthesizing', 'rendering']);
  try {
    const q = query(collection(db, 'users', user.uid, 'projects'), where('ownerId', '==', user.uid));
    const snap = await getDocsFromServer(q);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (!d) return;
      const rawStage = String(d.stage || 'queued') as VideoJob['stage'];
      const wasInterrupted = activeInterruptedStages.has(rawStage);
      const restoredStage: VideoJob['stage'] = wasInterrupted ? 'cancelled' : rawStage;
      const restoredDetail = wasInterrupted
        ? 'Phiên trước đã kết thúc giữa chừng — bấm "Thử lại" để tiếp tục'
        : String(d.statusDetail || '');

      const restoredSegments: SegmentItem[] = Array.isArray(d.segments)
        ? d.segments.map((s: Record<string, unknown>, i: number) => ({
            segId: String(s.segId || `seg_${i}`),
            isRootPost: Boolean(s.isRootPost),
            username: String(s.username || 'threads_user'),
            avatarUrl: typeof s.avatarUrl === 'string' && s.avatarUrl ? s.avatarUrl : undefined,
            rawText: String(s.rawText || ''),
            spokenText: String(s.spokenText || ''),
            likes: Number(s.likes) || 0,
            replies: Number(s.replies) || 0,
            reposts: Number(s.reposts) || 0,
            enabled: s.enabled !== false,
            voiceId: String(s.voiceId || 'vi_kore_sweet'),
            durationSec: Number(s.durationSec) || 0,
            startSec: Number(s.startSec) || 0,
            endSec: Number(s.endSec) || 0,
          }))
        : [];

      projects.push({
        jobId: sanitizeId(String(d.jobId || docSnap.id)),
        sourceUrl: String(d.sourceUrl || ''),
        manualScript: String(d.manualScript || ''),
        titleSlug: String(d.titleSlug || 'threads_video'),
        createdAt: String(d.createdAtLabel || ''),
        priority: d.priority === 'high' || d.priority === 'low' ? d.priority : 'normal',
        queueOrder: Number(d.queueOrder) || 1,
        requireReview: Boolean(d.requireReview),
        commentMode:
          d.commentMode === 'top_likes_no_author' || d.commentMode === 'author_only'
            ? d.commentMode
            : 'top_likes_with_author',
        maxComments: Math.round(clamp(Number(d.maxComments ?? 6), 1, 20)),
        voiceSpeed: Number(clamp(Number(d.voiceSpeed ?? 1.2), 0.5, 2.5).toFixed(2)),
        voiceAssignMode:
          d.voiceAssignMode === 'round_robin' || d.voiceAssignMode === 'single'
            ? d.voiceAssignMode
            : 'random',
        selectedVoices: Array.isArray(d.selectedVoices)
          ? d.selectedVoices.filter((v: unknown): v is string => typeof v === 'string').slice(0, 15)
          : ['vi_kore_sweet'],
        layout: sanitizeLayout(d.layout as LayoutConfig),
        media: sanitizeMedia(d.media as MediaConfig),
        stage: restoredStage,
        progressPct: clamp(Number(d.progressPct) || 0, 0, 100),
        statusDetail: restoredDetail,
        errorMessage: typeof d.errorMessage === 'string' && d.errorMessage ? d.errorMessage : undefined,
        outputMp4Url: typeof d.outputMp4Url === 'string' && d.outputMp4Url ? d.outputMp4Url : undefined,
        outputFilename:
          typeof d.outputFilename === 'string' && d.outputFilename ? d.outputFilename : undefined,
        totalDurationSec: Number(d.totalDurationSec) || 0,
        segments: restoredSegments,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, projectsPath);
  }

  return {
    hasWorkspaceDoc,
    workspace,
    presets,
    projects: projects.sort((a, b) => a.queueOrder - b.queueOrder),
  };
}

export async function saveUserWorkspaceToCloud(
  user: User,
  workspace: WorkspaceSnapshot,
  existsOnCloud: boolean
): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const cleanWorkspace = sanitizeWorkspace(workspace);
  const email = String(user.email || '').slice(0, 200);
  const displayName = String(user.displayName || 'Google User').slice(0, 120);

  try {
    if (!existsOnCloud) {
      await setDoc(ref, {
        ownerId: user.uid,
        email,
        displayName,
        workspace: cleanWorkspace,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email,
        displayName,
        workspace: cleanWorkspace,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existsOnCloud ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function savePresetToCloud(
  user: User,
  preset: PresetProfile,
  existsOnCloud: boolean
): Promise<void> {
  const presetId = sanitizeId(preset.id);
  const path = `users/${user.uid}/presets/${presetId}`;
  const ref = doc(db, 'users', user.uid, 'presets', presetId);
  const selectedVoices = preset.selectedVoices.length ? preset.selectedVoices.slice(0, 15) : ['vi_kore_sweet'];

  try {
    if (!existsOnCloud) {
      await setDoc(ref, {
        ownerId: user.uid,
        id: presetId,
        name: String(preset.name || 'Preset').slice(0, 120),
        commentMode: preset.commentMode,
        maxComments: Math.round(clamp(preset.maxComments, 1, 20)),
        voiceSpeed: Number(clamp(preset.voiceSpeed, 0.5, 2.5).toFixed(2)),
        voiceAssignMode: preset.voiceAssignMode,
        selectedVoices,
        layout: sanitizeLayout(preset.layout),
        media: sanitizeMedia(preset.media),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: String(preset.name || 'Preset').slice(0, 120),
        commentMode: preset.commentMode,
        maxComments: Math.round(clamp(preset.maxComments, 1, 20)),
        voiceSpeed: Number(clamp(preset.voiceSpeed, 0.5, 2.5).toFixed(2)),
        voiceAssignMode: preset.voiceAssignMode,
        selectedVoices,
        layout: sanitizeLayout(preset.layout),
        media: sanitizeMedia(preset.media),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existsOnCloud ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

const VALID_STAGES = new Set<VideoJob['stage']>([
  'queued',
  'scraping',
  'normalizing',
  'awaiting_review',
  'synthesizing',
  'rendering',
  'completed',
  'failed',
  'cancelled',
]);

function sanitizePriority(p: unknown): TaskPriority {
  return p === 'high' || p === 'low' ? p : 'normal';
}

function sanitizeCommentMode(m: unknown): CommentMode {
  return m === 'top_likes_no_author' || m === 'author_only' ? m : 'top_likes_with_author';
}

function sanitizeVoiceAssignMode(m: unknown): VoiceAssignMode {
  return m === 'round_robin' || m === 'single' ? m : 'random';
}

function sanitizeStage(s: unknown): VideoJob['stage'] {
  return typeof s === 'string' && VALID_STAGES.has(s as VideoJob['stage'])
    ? (s as VideoJob['stage'])
    : 'queued';
}

function sanitizeVoicesList(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 15)
    : [];
}

export async function createProjectInCloud(user: User, job: VideoJob): Promise<void> {
  const projectId = sanitizeId(job.jobId);
  const path = `users/${user.uid}/projects/${projectId}`;
  const ref = doc(db, 'users', user.uid, 'projects', projectId);

  const payload: Record<string, unknown> = {
    ownerId: user.uid,
    jobId: projectId,
    sourceUrl: String(job.sourceUrl || '').slice(0, 2048),
    manualScript: String(job.manualScript || '').slice(0, 50000),
    titleSlug: (String(job.titleSlug || 'threads_video').trim() || 'threads_video').slice(0, 160),
    createdAtLabel: String(job.createdAt || '').slice(0, 64),
    priority: sanitizePriority(job.priority),
    queueOrder: Number.isFinite(Number(job.queueOrder)) ? Number(job.queueOrder) : 1,
    requireReview: Boolean(job.requireReview),
    commentMode: sanitizeCommentMode(job.commentMode),
    maxComments: Math.round(clamp(Number(job.maxComments ?? 6), 1, 20)),
    voiceSpeed: Number(clamp(Number(job.voiceSpeed ?? 1.2), 0.5, 2.5).toFixed(2)),
    voiceAssignMode: sanitizeVoiceAssignMode(job.voiceAssignMode),
    selectedVoices: sanitizeVoicesList(job.selectedVoices),
    layout: sanitizeLayout(job.layout),
    media: sanitizeMedia(job.media),
    stage: sanitizeStage(job.stage),
    progressPct: clamp(Number(job.progressPct ?? 0), 0, 100),
    statusDetail: String(job.statusDetail || '').slice(0, 500),
    totalDurationSec: clamp(Number(job.totalDurationSec) || 0, 0, 36000),
    segments: sanitizeSegmentsForCloud(job.segments),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (job.errorMessage) {
    payload.errorMessage = String(job.errorMessage).slice(0, 1000);
  }
  if (job.outputMp4Url) {
    payload.outputMp4Url = String(job.outputMp4Url).slice(0, 2048);
  }
  if (job.outputFilename) {
    payload.outputFilename = String(job.outputFilename).slice(0, 255);
  }

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProjectSchedulingInCloud(user: User, job: VideoJob): Promise<void> {
  const projectId = sanitizeId(job.jobId);
  const path = `users/${user.uid}/projects/${projectId}`;
  const ref = doc(db, 'users', user.uid, 'projects', projectId);

  const patch: Record<string, unknown> = {
    priority: sanitizePriority(job.priority),
    queueOrder: Number.isFinite(Number(job.queueOrder)) ? Number(job.queueOrder) : 1,
    stage: sanitizeStage(job.stage),
    progressPct: clamp(Number(job.progressPct ?? 0), 0, 100),
    statusDetail: String(job.statusDetail || '').slice(0, 500),
    updatedAt: serverTimestamp(),
  };

  if (job.errorMessage) {
    patch.errorMessage = String(job.errorMessage).slice(0, 1000);
  }

  try {
    await updateDoc(ref, patch);
  } catch (err) {
    console.warn('[cloudStore] updateProjectScheduling failed', {
      projectId,
      stage: patch.stage,
      keys: Object.keys(patch),
    });
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProjectContentInCloud(user: User, job: VideoJob): Promise<void> {
  const projectId = sanitizeId(job.jobId);
  const path = `users/${user.uid}/projects/${projectId}`;
  const ref = doc(db, 'users', user.uid, 'projects', projectId);

  const patch: Record<string, unknown> = {
    priority: sanitizePriority(job.priority),
    queueOrder: Number.isFinite(Number(job.queueOrder)) ? Number(job.queueOrder) : 1,
    titleSlug: (String(job.titleSlug || 'threads_video').trim() || 'threads_video').slice(0, 160),
    stage: sanitizeStage(job.stage),
    progressPct: clamp(Number(job.progressPct ?? 0), 0, 100),
    statusDetail: String(job.statusDetail || '').slice(0, 500),
    totalDurationSec: clamp(Number(job.totalDurationSec) || 0, 0, 36000),
    segments: sanitizeSegmentsForCloud(job.segments),
    layout: sanitizeLayout(job.layout),
    media: sanitizeMedia(job.media),
    updatedAt: serverTimestamp(),
  };

  if (job.errorMessage) {
    patch.errorMessage = String(job.errorMessage).slice(0, 1000);
  }
  if (job.outputMp4Url) {
    patch.outputMp4Url = String(job.outputMp4Url).slice(0, 2048);
  }
  if (job.outputFilename) {
    patch.outputFilename = String(job.outputFilename).slice(0, 255);
  }

  try {
    await updateDoc(ref, patch);
  } catch (err) {
    console.warn('[cloudStore] updateProjectContent failed', {
      projectId,
      stage: patch.stage,
      segCount: Array.isArray(patch.segments) ? patch.segments.length : 0,
      keys: Object.keys(patch),
    });
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProjectInCloud(user: User, jobId: string): Promise<void> {
  const projectId = sanitizeId(jobId);
  const path = `users/${user.uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
