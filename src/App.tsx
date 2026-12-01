import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Edit3,
  FolderOpen,
  Layers,
  Loader2,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  StickyNote,
  Sun,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { ConcurrencySettings } from './components/ConcurrencySettings';
import { GoogleKeepPanel } from './components/GoogleKeepPanel';
import { MediaSourcePanel } from './components/MediaSourcePanel';
import { QueueWorkspace } from './components/QueueWorkspace';
import { ScriptInspector } from './components/ScriptInspector';
import { StagePreview } from './components/StagePreview';
import { VoiceStudio } from './components/VoiceStudio';
import {
  DEFAULT_LAYOUT,
  DEFAULT_MEDIA,
  DEFAULT_PRESETS,
  MEDIA_ASSETS,
  SAMPLE_VIDEO1_SCRIPT,
  VOICE_OPTIONS,
} from './data/mediaCatalog';
import { renderThreadsCardPngBase64 } from './lib/cardRenderer';
import {
  createProjectInCloud,
  deleteProjectInCloud,
  loadUserCloudData,
  savePresetToCloud,
  saveUserWorkspaceToCloud,
  updateProjectContentInCloud,
  updateProjectSchedulingInCloud,
  WorkspaceSnapshot,
} from './lib/cloudStore';
import { googleSignIn, logoutGoogle, subscribeFirebaseAuth } from './lib/firebase';
import {
  assignVoicesToSegments,
  makeSlug,
  normalizeTeencodeOffline,
  parseManualScript,
} from './lib/teencode';
import {
  CommentMode,
  LayoutConfig,
  LogEntry,
  MediaConfig,
  PresetProfile,
  QueueExecutionMode,
  SegmentItem,
  TASK_PRIORITY_LABELS_VI,
  TASK_PRIORITY_WEIGHT,
  TaskPriority,
  VideoJob,
  VoiceAssignMode,
} from './types/studio';

type NavKey = 'queue' | 'inspector' | 'voices' | 'media' | 'keep' | 'settings';

interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

const DEFAULT_PREVIEW_SEGMENT: SegmentItem = {
  segId: 'preview',
  isRootPost: true,
  username: 'yumemikawa',
  rawText:
    'Có ai thích từ “nức nở” trong tiếng Việt giống mình không. Đối với mình đây là từ mình thích nhất. Nó rất đặc biệt và mình ko tìm đc bất cứ từ nước ngoài nào cho mình cảm giác giống nó hết',
  spokenText:
    'Có ai thích từ nức nở trong tiếng Việt giống mình không. Đối với mình đây là từ mình thích nhất.',
  likes: 7800,
  replies: 222,
  reposts: 433,
  enabled: true,
  voiceId: 'vi_kore_sweet',
  durationSec: 0,
  startSec: 0,
  endSec: 0,
};

function nowStamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function randomPick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function safeJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  const txt = await res.text();
  try {
    return JSON.parse(txt) as T;
  } catch {
    if (/^\s*<!doctype|^\s*<html/i.test(txt)) {
      return {
        error: `Máy chủ đang khởi động lại hoặc tạm bận (HTTP ${res.status}). Vui lòng thử lại sau vài giây.`,
      } as T;
    }
    return { error: txt.slice(0, 200) || `HTTP ${res.status}` } as T;
  }
}

async function fetchApiWithRetry(url: string, init?: RequestInit, retries = 4): Promise<Response> {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, init);
      const ct = res.headers.get('content-type') || '';
      const isHtmlInterstitial =
        ct.includes('text/html') || res.status === 502 || res.status === 503 || res.status === 504;
      if (isHtmlInterstitial && attempt < retries - 1) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      if (attempt >= retries - 1) throw err;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  return fetch(url, init);
}

export default function App() {
  // Theme & Navigation
  const [darkMode, setDarkMode] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeNav, setActiveNav] = useState<NavKey>('queue');
  const [stageTab, setStageTab] = useState<'layout' | 'video'>('layout');

  // Studio Configuration State
  const [presets, setPresets] = useState<PresetProfile[]>(DEFAULT_PRESETS);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(DEFAULT_PRESETS[0].id);
  const [layout, setLayout] = useState<LayoutConfig>({ ...DEFAULT_LAYOUT });
  const [media, setMedia] = useState<MediaConfig>({ ...DEFAULT_MEDIA });
  const [commentMode, setCommentMode] = useState<CommentMode>('top_likes_with_author');
  const [maxComments, setMaxComments] = useState<number>(6);
  const [voiceSpeed, setVoiceSpeed] = useState<number>(1.2);
  const [voiceAssignMode, setVoiceAssignMode] = useState<VoiceAssignMode>('random');
  const [selectedVoices, setSelectedVoices] = useState<string[]>(DEFAULT_PRESETS[0].selectedVoices);
  const [requireReview, setRequireReview] = useState<boolean>(false);

  // Concurrency & Server Health
  const [maxAiWorkers, setMaxAiWorkers] = useState(3);
  const [maxTtsWorkers, setMaxTtsWorkers] = useState(2);
  const [maxRenderWorkers, setMaxRenderWorkers] = useState(1);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(true);
  const [geminiConfigured, setGeminiConfigured] = useState(true);

  // Batch Input & Task Queue
  const [inputMode, setInputMode] = useState<'urls' | 'manual'>('urls');
  const [batchInput, setBatchInput] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('normal');
  const [queueExecutionMode, setQueueExecutionMode] = useState<QueueExecutionMode>('priority');
  const [queuePaused, setQueuePaused] = useState<boolean>(false);
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [inspectJobId, setInspectJobId] = useState<string | null>(null);
  const [selectedSegIdx, setSelectedSegIdx] = useState<number>(0);

  // Logs, Command Palette & Toasts
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logOpen, setLogOpen] = useState(true);
  const [logFilter, setLogFilter] = useState('');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Google Auth & Cloud Sync State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const cancelledJobsRef = useRef<Set<string>>(new Set());
  const activeRunningRef = useRef<Set<string>>(new Set());
  const nextQueueOrderRef = useRef<number>(1);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const stageSectionRef = useRef<HTMLDivElement | null>(null);

  // Cloud sync bookkeeping refs
  const hasWorkspaceDocRef = useRef(false);
  const workspaceSyncPromiseRef = useRef<Promise<void> | null>(null);
  const jobSyncInFlightRef = useRef<Promise<void> | null>(null);
  const jobSyncPendingRef = useRef(false);
  const cloudSyncedPresetIdsRef = useRef<Set<string>>(new Set());
  const cloudSyncedProjectIdsRef = useRef<Set<string>>(new Set());
  const completedOnCloudRef = useRef<Set<string>>(new Set());
  const lastSyncedProjectsRef = useRef<Map<string, string>>(new Map());
  const failedProjectSyncFpRef = useRef<Map<string, string>>(new Map());
  const lastSyncedWorkspaceRef = useRef<string>('');
  const suppressCloudSaveRef = useRef(false);
  const latestStateRef = useRef<{
    workspace: WorkspaceSnapshot;
    jobs: VideoJob[];
    presets: PresetProfile[];
  } | null>(null);

  const appendLog = useCallback((message: string, level: 'INFO' | 'WARN' | 'ERROR' = 'INFO') => {
    setLogs((prev) => [
      ...prev.slice(-199),
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: nowStamp(),
        level,
        message,
      },
    ]);
  }, []);

  const notify = useCallback(
    (message: string, variant: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Fetch server capabilities & check Ctrl+K
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        setFfmpegAvailable(Boolean(d.ffmpeg));
        setGeminiConfigured(Boolean(d.geminiConfigured));
        appendLog(
          `Threads Studio Pro sẵn sàng · FFmpeg ${d.ffmpeg ? 'hoạt động' : 'chưa sẵn sàng'} · Gemini AI & TTS ${
            d.geminiConfigured ? 'đã kết nối' : 'chưa cấu hình key'
          }`
        );
      })
      .catch(() => {
        appendLog('Không kiểm tra được trạng thái máy chủ backend.', 'WARN');
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendLog]);

  const currentWorkspaceSnapshot: WorkspaceSnapshot = useMemo(
    () => ({
      inputMode,
      batchInput,
      commentMode,
      maxComments,
      voiceSpeed,
      voiceAssignMode,
      selectedVoices,
      requireReview,
      newTaskPriority,
      queueExecutionMode,
      maxAiWorkers,
      maxTtsWorkers,
      maxRenderWorkers,
      darkMode,
      selectedPresetId,
      layout,
      media,
    }),
    [
      batchInput,
      commentMode,
      darkMode,
      inputMode,
      layout,
      maxAiWorkers,
      maxComments,
      maxRenderWorkers,
      maxTtsWorkers,
      media,
      newTaskPriority,
      queueExecutionMode,
      requireReview,
      selectedPresetId,
      selectedVoices,
      voiceAssignMode,
      voiceSpeed,
    ]
  );

  useEffect(() => {
    latestStateRef.current = {
      workspace: currentWorkspaceSnapshot,
      jobs,
      presets,
    };
  }, [currentWorkspaceSnapshot, jobs, presets]);

  // Subscribe to Firebase Auth & automatically hydrate/merge cloud projects, presets, and studio state
  useEffect(() => {
    let active = true;
    const unsub = subscribeFirebaseAuth((user) => {
      if (!active) return;
      setAuthUser(user);
      if (!user) {
        setCloudReady(false);
        setCloudSyncStatus('idle');
        hasWorkspaceDocRef.current = false;
        workspaceSyncPromiseRef.current = null;
        jobSyncInFlightRef.current = null;
        jobSyncPendingRef.current = false;
        cloudSyncedPresetIdsRef.current.clear();
        cloudSyncedProjectIdsRef.current.clear();
        completedOnCloudRef.current.clear();
        lastSyncedProjectsRef.current.clear();
        failedProjectSyncFpRef.current.clear();
        lastSyncedWorkspaceRef.current = '';
        return;
      }

      setCloudReady(false);
      setCloudSyncStatus('saving');
      void (async () => {
        try {
          const cloud = await loadUserCloudData(user);
          if (!active) return;

          suppressCloudSaveRef.current = true;
          hasWorkspaceDocRef.current = cloud.hasWorkspaceDoc;

          const localSnap = latestStateRef.current;

          if (cloud.workspace) {
            const w = cloud.workspace;
            setInputMode(w.inputMode);
            if (!localSnap?.workspace.batchInput.trim() && w.batchInput) {
              setBatchInput(w.batchInput);
            } else if (!localSnap?.workspace.batchInput.trim()) {
              setBatchInput(w.batchInput);
            }
            setCommentMode(w.commentMode);
            setMaxComments(w.maxComments);
            setVoiceSpeed(w.voiceSpeed);
            setVoiceAssignMode(w.voiceAssignMode);
            if (w.selectedVoices.length) setSelectedVoices(w.selectedVoices);
            setRequireReview(w.requireReview);
            setNewTaskPriority(w.newTaskPriority);
            setQueueExecutionMode(w.queueExecutionMode);
            setMaxAiWorkers(w.maxAiWorkers);
            setMaxTtsWorkers(w.maxTtsWorkers);
            setMaxRenderWorkers(w.maxRenderWorkers);
            setDarkMode(w.darkMode);
            setSelectedPresetId(w.selectedPresetId);
            setLayout(w.layout);
            setMedia(w.media);
            lastSyncedWorkspaceRef.current = JSON.stringify(w);
          } else if (localSnap) {
            await saveUserWorkspaceToCloud(user, localSnap.workspace, false);
            hasWorkspaceDocRef.current = true;
            lastSyncedWorkspaceRef.current = JSON.stringify(localSnap.workspace);
          }

          // Merge presets (keep defaults + cloud custom presets + local custom presets)
          const defaultIds = new Set(DEFAULT_PRESETS.map((p) => p.id));
          const mergedCustomMap = new Map<string, PresetProfile>();
          cloud.presets.forEach((p) => {
            cloudSyncedPresetIdsRef.current.add(p.id);
            mergedCustomMap.set(p.id, p);
          });
          if (localSnap) {
            for (const lp of localSnap.presets) {
              if (!defaultIds.has(lp.id) && !mergedCustomMap.has(lp.id)) {
                mergedCustomMap.set(lp.id, lp);
                await savePresetToCloud(user, lp, false);
                cloudSyncedPresetIdsRef.current.add(lp.id);
              }
            }
          }
          setPresets([...DEFAULT_PRESETS, ...Array.from(mergedCustomMap.values())]);

          // Merge projects/jobs (cloud projects + any local jobs created before sign-in)
          const mergedJobsMap = new Map<string, VideoJob>();
          cloud.projects.forEach((cp) => {
            cloudSyncedProjectIdsRef.current.add(cp.jobId);
            if (cp.stage === 'completed') {
              completedOnCloudRef.current.add(cp.jobId);
            }
            const segFp = cp.segments
              .map((s) => `${s.segId}:${s.enabled}:${s.voiceId}:${s.spokenText.length}`)
              .join('|');
            lastSyncedProjectsRef.current.set(
              cp.jobId,
              JSON.stringify({
                priority: cp.priority,
                queueOrder: cp.queueOrder,
                stage: cp.stage,
                titleSlug: cp.titleSlug,
                outputMp4Url: cp.outputMp4Url || '',
                segFingerprint: segFp,
                statusDetail: cp.statusDetail,
              })
            );
            mergedJobsMap.set(cp.jobId, cp);
          });

          if (localSnap) {
            for (const lj of localSnap.jobs) {
              if (!mergedJobsMap.has(lj.jobId)) {
                mergedJobsMap.set(lj.jobId, lj);
                await createProjectInCloud(user, lj);
                cloudSyncedProjectIdsRef.current.add(lj.jobId);
                if (lj.stage === 'completed') {
                  completedOnCloudRef.current.add(lj.jobId);
                }
                const segFp = lj.segments
                  .map((s) => `${s.segId}:${s.enabled}:${s.voiceId}:${s.spokenText.length}`)
                  .join('|');
                lastSyncedProjectsRef.current.set(
                  lj.jobId,
                  JSON.stringify({
                    priority: lj.priority,
                    queueOrder: lj.queueOrder,
                    stage: lj.stage,
                    titleSlug: lj.titleSlug,
                    outputMp4Url: lj.outputMp4Url || '',
                    segFingerprint: segFp,
                    statusDetail: lj.statusDetail,
                  })
                );
              }
            }
          }

          const mergedJobs = Array.from(mergedJobsMap.values()).sort(
            (a, b) => a.queueOrder - b.queueOrder
          );
          if (mergedJobs.length) {
            const maxOrder = mergedJobs.reduce((m, j) => Math.max(m, j.queueOrder), 0);
            nextQueueOrderRef.current = Math.max(nextQueueOrderRef.current, maxOrder + 1);
            // Pause auto-dispatch on fresh cloud restore if any restored jobs are queued
            if (
              !localSnap?.jobs.length &&
              mergedJobs.some((j) => j.stage === 'queued')
            ) {
              setQueuePaused(true);
            }
            setJobs(mergedJobs);
            const firstDone = mergedJobs.find((j) => j.stage === 'completed' && j.outputMp4Url);
            if (firstDone) {
              setSelectedJobId((prev) => prev || firstDone.jobId);
            } else {
              setSelectedJobId((prev) => prev || mergedJobs[0].jobId);
            }
          }

          setCloudSyncStatus('saved');
          setCloudReady(true);
          appendLog(
            `Đã đồng bộ tài khoản Google (${user.email || 'Google'}): ${mergedJobs.length} dự án & cấu hình Studio.`
          );
        } catch (err) {
          console.error('Cloud load error:', err);
          setCloudSyncStatus('error');
          setCloudReady(true);
        } finally {
          setTimeout(() => {
            suppressCloudSaveRef.current = false;
          }, 250);
        }
      })();
    });

    return () => {
      active = false;
      unsub();
    };
  }, [appendLog]);

  const persistWorkspaceSerialized = useCallback(
    async (user: User, workspace: WorkspaceSnapshot, serialized?: string) => {
      const doSave = async () => {
        const exists = hasWorkspaceDocRef.current;
        await saveUserWorkspaceToCloud(user, workspace, exists);
        hasWorkspaceDocRef.current = true;
        if (serialized) {
          lastSyncedWorkspaceRef.current = serialized;
        }
      };
      const prev = workspaceSyncPromiseRef.current || Promise.resolve();
      const next = prev.catch(() => {}).then(doSave);
      workspaceSyncPromiseRef.current = next;
      try {
        await next;
      } finally {
        if (workspaceSyncPromiseRef.current === next) {
          workspaceSyncPromiseRef.current = null;
        }
      }
    },
    []
  );

  // Debounced auto-save of Studio Workspace State (layout, media, voices, draft input, settings)
  useEffect(() => {
    if (!authUser || !cloudReady || suppressCloudSaveRef.current) return;
    const serialized = JSON.stringify(currentWorkspaceSnapshot);
    if (serialized === lastSyncedWorkspaceRef.current) return;

    setCloudSyncStatus('saving');
    const timer = setTimeout(() => {
      void persistWorkspaceSerialized(authUser, currentWorkspaceSnapshot, serialized)
        .then(() => {
          setCloudSyncStatus('saved');
        })
        .catch(() => {
          setCloudSyncStatus('error');
        });
    }, 900);

    return () => clearTimeout(timer);
  }, [authUser, cloudReady, currentWorkspaceSnapshot, persistWorkspaceSerialized]);

  // Auto-sync Jobs/Projects to Firestore (strictly single-flight to avoid duplicate create races)
  useEffect(() => {
    if (!authUser || !cloudReady || suppressCloudSaveRef.current) return;
    const activeTransientStages = new Set(['scraping', 'normalizing', 'synthesizing', 'rendering']);

    const runSyncPass = async () => {
      const snapshotJobs = latestStateRef.current?.jobs || jobs;
      const currentIds = new Set(snapshotJobs.map((j) => j.jobId));

      // Remove deleted projects from Firestore
      for (const knownId of Array.from(cloudSyncedProjectIdsRef.current)) {
        if (!currentIds.has(knownId)) {
          cloudSyncedProjectIdsRef.current.delete(knownId);
          completedOnCloudRef.current.delete(knownId);
          lastSyncedProjectsRef.current.delete(knownId);
          await deleteProjectInCloud(authUser, knownId).catch(() => {});
        }
      }

      // Create or update projects
      let hadFailure = false;
      for (const job of snapshotJobs) {
        const isExisting = cloudSyncedProjectIdsRef.current.has(job.jobId);
        // Completed projects are immutable on cloud per Terminal State Locking rules
        if (isExisting && completedOnCloudRef.current.has(job.jobId)) {
          continue;
        }

        const segFingerprint = job.segments
          .map((s) => `${s.segId}:${s.enabled}:${s.voiceId}:${s.spokenText.length}`)
          .join('|');
        const fp = JSON.stringify({
          priority: job.priority,
          queueOrder: job.queueOrder,
          stage: job.stage,
          titleSlug: job.titleSlug,
          outputMp4Url: job.outputMp4Url || '',
          segFingerprint,
          statusDetail: activeTransientStages.has(job.stage) ? job.stage : job.statusDetail,
        });

        const prevFp = lastSyncedProjectsRef.current.get(job.jobId);
        if (prevFp === fp || failedProjectSyncFpRef.current.get(job.jobId) === fp) continue;

        setCloudSyncStatus('saving');
        try {
          if (!hasWorkspaceDocRef.current && latestStateRef.current) {
            await persistWorkspaceSerialized(
              authUser,
              latestStateRef.current.workspace,
              JSON.stringify(latestStateRef.current.workspace)
            );
          }

          if (!isExisting) {
            await createProjectInCloud(authUser, job);
            cloudSyncedProjectIdsRef.current.add(job.jobId);
          } else {
            const prevObj = prevFp ? JSON.parse(prevFp) : {};
            const contentChanged =
              prevObj.titleSlug !== job.titleSlug ||
              prevObj.outputMp4Url !== (job.outputMp4Url || '') ||
              prevObj.segFingerprint !== segFingerprint ||
              job.stage === 'completed' ||
              job.stage === 'awaiting_review' ||
              job.stage === 'failed';

            if (contentChanged) {
              await updateProjectContentInCloud(authUser, job);
            } else {
              await updateProjectSchedulingInCloud(authUser, job);
            }
          }

          if (job.stage === 'completed') {
            completedOnCloudRef.current.add(job.jobId);
          }
          failedProjectSyncFpRef.current.delete(job.jobId);
          lastSyncedProjectsRef.current.set(job.jobId, fp);
        } catch {
          hadFailure = true;
          failedProjectSyncFpRef.current.set(job.jobId, fp);
        }
      }
      setCloudSyncStatus(hadFailure ? 'error' : 'saved');
    };

    const scheduleSerializedSync = () => {
      if (jobSyncInFlightRef.current) {
        jobSyncPendingRef.current = true;
        return;
      }
      let p: Promise<void> | null = null;
      p = (async () => {
        try {
          do {
            jobSyncPendingRef.current = false;
            await runSyncPass();
          } while (jobSyncPendingRef.current);
        } catch {
          setCloudSyncStatus('error');
        } finally {
          if (jobSyncInFlightRef.current === p) {
            jobSyncInFlightRef.current = null;
          }
        }
      })();
      jobSyncInFlightRef.current = p;
    };

    const timer = setTimeout(scheduleSerializedSync, 350);

    return () => clearTimeout(timer);
  }, [authUser, cloudReady, jobs, persistWorkspaceSerialized]);

  const handleHeaderGoogleLogin = async () => {
    setAuthLoading(true);
    try {
      const res = await googleSignIn();
      notify(
        `Đã đăng nhập Google (${res.user.email || 'Tài khoản Google'}) — tự động lưu toàn bộ dự án!`,
        'success'
      );
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Đăng nhập Google thất bại.', 'warning');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleHeaderGoogleLogout = async () => {
    await logoutGoogle();
    notify('Đã đăng xuất Google. Dữ liệu đám mây vẫn được bảo toàn trên tài khoản của bạn.', 'info');
  };

  const handleManualCloudSave = async () => {
    if (!authUser || !latestStateRef.current) return;
    setCloudSyncStatus('saving');
    try {
      await persistWorkspaceSerialized(
        authUser,
        latestStateRef.current.workspace,
        JSON.stringify(latestStateRef.current.workspace)
      );
      setCloudSyncStatus('saved');
      notify('Đã lưu toàn bộ cấu hình & dự án lên tài khoản Google.', 'success');
    } catch {
      setCloudSyncStatus('error');
      notify('Không thể đồng bộ lên đám mây lúc này.', 'error');
    }
  };

  const updateJob = useCallback((jobId: string, updater: (prev: VideoJob) => VideoJob) => {
    setJobs((prev) => prev.map((j) => (j.jobId === jobId ? updater(j) : j)));
  }, []);

  // Synthesize & render MP4 phase
  const runRenderPhase = useCallback(
    async (jobSnapshot: VideoJob) => {
      const jobId = jobSnapshot.jobId;
      if (cancelledJobsRef.current.has(jobId)) return;

      const enabledSegments = jobSnapshot.segments.filter(
        (s) => s.enabled && (s.spokenText.trim() || s.rawText.trim())
      );

      if (!enabledSegments.length) {
        updateJob(jobId, (j) => ({
          ...j,
          stage: 'failed',
          statusDetail: 'Không có đoạn nội dung nào được bật.',
        }));
        return;
      }

      try {
        updateJob(jobId, (j) => ({
          ...j,
          stage: 'synthesizing',
          progressPct: 55,
          statusDetail: `Đang tạo giọng đọc AI (${enabledSegments.length} đoạn)...`,
        }));
        appendLog(`[Job #${jobId}] Bắt đầu tổng hợp giọng đọc & dựng thẻ Threads (${enabledSegments.length} đoạn).`);

        // Concurrency-limited TTS synthesis
        const synthResults: Array<{
          seg: SegmentItem;
          audioBase64: string;
          durationSec: number;
          cardPngBase64: string;
        }> = new Array(enabledSegments.length);

        let nextIdx = 0;
        const workerCount = Math.max(1, Math.min(maxTtsWorkers, enabledSegments.length));

        const runWorker = async () => {
          while (nextIdx < enabledSegments.length) {
            if (cancelledJobsRef.current.has(jobId)) return;
            const idx = nextIdx++;
            const seg = enabledSegments[idx];
            const voice =
              VOICE_OPTIONS.find((v) => v.id === seg.voiceId) || VOICE_OPTIONS[0];
            const textToSpeak = seg.spokenText.trim() || seg.rawText.trim();

            const [ttsResp, cardPngBase64] = await Promise.all([
              fetchApiWithRetry('/api/tts/synthesize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  text: textToSpeak,
                  prebuiltName: voice.prebuiltName,
                  stylePrompt: voice.stylePrompt,
                  speed: jobSnapshot.voiceSpeed,
                }),
              }),
              renderThreadsCardPngBase64(seg, jobSnapshot.layout, 920),
            ]);

            const ttsData = await safeJson<{ audioBase64?: string; durationSec?: number; error?: string }>(ttsResp);
            if (!ttsResp.ok || !ttsData.audioBase64) {
              throw new Error(ttsData.error || `Lỗi tạo giọng đọc đoạn #${idx + 1}`);
            }

            synthResults[idx] = {
              seg,
              audioBase64: ttsData.audioBase64,
              durationSec: Number(ttsData.durationSec) || 2.0,
              cardPngBase64,
            };

            const doneCount = synthResults.filter(Boolean).length;
            const pct = 55 + Math.round((doneCount / enabledSegments.length) * 25);
            updateJob(jobId, (j) => ({
              ...j,
              progressPct: pct,
              statusDetail: `Đã tạo giọng & thẻ ${doneCount}/${enabledSegments.length}`,
            }));
          }
        };

        await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
        if (cancelledJobsRef.current.has(jobId)) return;

        // Build contiguous timeline with 0.18s breather
        let cursor = 0;
        const timelinePayload = synthResults.map((item, i) => {
          const startSec = Math.round(cursor * 1000) / 1000;
          const extra = i < synthResults.length - 1 ? 0.18 : 0.25;
          const endSec = Math.round((cursor + item.durationSec + extra) * 1000) / 1000;
          cursor = endSec;
          return {
            segId: item.seg.segId,
            cardPngBase64: item.cardPngBase64,
            audioBase64: item.audioBase64,
            durationSec: item.durationSec,
            startSec,
            endSec,
          };
        });

        updateJob(jobId, (j) => ({
          ...j,
          stage: 'rendering',
          progressPct: 86,
          statusDetail: 'Đang ghép video 1080×1920 & trộn âm thanh FFmpeg...',
        }));
        appendLog(`[Job #${jobId}] Đang ghép video 1080×1920 (tổng thời lượng ~${cursor.toFixed(1)}s)...`);

        const bgPool = MEDIA_ASSETS.filter(
          (a) => a.category === 'bg' && jobSnapshot.media.selectedBgIds.includes(a.id)
        );
        const subPool = MEDIA_ASSETS.filter(
          (a) => a.category === 'sub' && jobSnapshot.media.selectedSubIds.includes(a.id)
        );
        const bgmPool = MEDIA_ASSETS.filter(
          (a) => a.category === 'bgm' && jobSnapshot.media.selectedBgmIds.includes(a.id)
        );
        const sfxPool = MEDIA_ASSETS.filter(
          (a) => a.category === 'sfx' && jobSnapshot.media.selectedSfxIds.includes(a.id)
        );

        const pickedBg = (bgPool.length ? randomPick(bgPool) : MEDIA_ASSETS[0]).url;
        const pickedBgm = bgmPool.length ? randomPick(bgmPool).url : '';

        const renderResp = await fetchApiWithRetry('/api/render/mp4', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId,
            titleSlug: jobSnapshot.titleSlug,
            async: true,
            layout: jobSnapshot.layout,
            media: {
              bgVideoUrl: pickedBg,
              subVideoUrls: subPool.map((s) => s.url),
              bgmUrl: pickedBgm,
              bgmEnabled: jobSnapshot.media.bgmEnabled,
              bgmVolumePct: jobSnapshot.media.bgmVolumePct,
              sfxUrls: sfxPool.map((s) => s.url),
              sfxEnabled: jobSnapshot.media.sfxEnabled,
              sfxVolumePct: jobSnapshot.media.sfxVolumePct,
            },
            segments: timelinePayload,
          }),
        });

        let renderData = await safeJson<{
          renderId?: string;
          status?: string;
          mp4Url?: string;
          filename?: string;
          durationSec?: number;
          error?: string;
        }>(renderResp);
        if (!renderResp.ok) {
          throw new Error(renderData.error || 'FFmpeg không thể khởi chạy ghép video MP4.');
        }

        if (renderData.renderId) {
          const pollStart = Date.now();
          while (Date.now() - pollStart < 600_000) {
            if (cancelledJobsRef.current.has(jobId)) return;
            await new Promise((r) => setTimeout(r, 1500));
            const statusResp = await fetchApiWithRetry(
              `/api/render/status/${encodeURIComponent(renderData.renderId)}`
            );
            const statusData = await safeJson<{
              status?: string;
              mp4Url?: string;
              filename?: string;
              durationSec?: number;
              error?: string;
            }>(statusResp);
            if (!statusResp.ok || statusData.status === 'failed') {
              throw new Error(statusData.error || 'FFmpeg không thể xuất file MP4.');
            }
            if (statusData.status === 'completed' && statusData.mp4Url) {
              renderData = statusData;
              break;
            }
          }
        }

        if (!renderData.mp4Url) {
          throw new Error(renderData.error || 'FFmpeg không thể xuất file MP4.');
        }

        updateJob(jobId, (j) => ({
          ...j,
          stage: 'completed',
          progressPct: 100,
          outputMp4Url: renderData.mp4Url,
          outputFilename: renderData.filename,
          totalDurationSec: Number(renderData.durationSec) || cursor,
          statusDetail: `Hoàn tất (${(Number(renderData.durationSec) || cursor).toFixed(1)}s) → ${renderData.filename}`,
        }));

        appendLog(`[Job #${jobId}] Xuất thành công 1080×1920 MP4 → ${renderData.filename}`);
        notify(`Xuất xong MP4 cho Job #${jobId}!`, 'success');
        setSelectedJobId(jobId);
        setStageTab('video');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Lỗi không xác định';
        appendLog(`[Job #${jobId}] Lỗi xuất video: ${msg}`, 'ERROR');
        updateJob(jobId, (j) => ({
          ...j,
          stage: 'failed',
          errorMessage: msg,
          statusDetail: `Lỗi: ${msg}`,
        }));
        notify(`Job #${jobId} gặp lỗi: ${msg}`, 'error');
      }
    },
    [appendLog, maxTtsWorkers, notify, updateJob]
  );

  // Ingest & Normalize Phase
  const runIngestPhase = useCallback(
    async (job: VideoJob) => {
      const jobId = job.jobId;
      if (cancelledJobsRef.current.has(jobId)) return;

      try {
        updateJob(jobId, (j) => ({
          ...j,
          stage: 'scraping',
          progressPct: 14,
          statusDetail: job.manualScript ? 'Đang phân tích kịch bản...' : 'Đang cào bài viết Threads...',
        }));

        let slug = 'threads_video';
        let segments: SegmentItem[] = [];

        if (job.manualScript.trim()) {
          const parsed = parseManualScript(job.manualScript, job.maxComments);
          slug = parsed.slug;
          segments = parsed.segments;
        } else {
          const scrapeRes = await fetchApiWithRetry('/api/threads/scrape', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: job.sourceUrl,
              maxComments: job.maxComments,
              commentMode: job.commentMode,
            }),
          });
          const scrapeData = await safeJson<{ segments?: SegmentItem[]; error?: string }>(scrapeRes);
          if (!scrapeRes.ok || !Array.isArray(scrapeData.segments)) {
            throw new Error(scrapeData.error || 'Không lấy được nội dung Threads.');
          }
          segments = scrapeData.segments;
          slug = makeSlug(segments[0]?.rawText || 'threads_video');
        }

        if (cancelledJobsRef.current.has(jobId)) return;

        updateJob(jobId, (j) => ({
          ...j,
          titleSlug: slug,
          segments,
          stage: 'normalizing',
          progressPct: 34,
          statusDetail: 'Đang bung từ viết tắt Teencode...',
        }));
        appendLog(`[Job #${jobId}] Thu thập xong ${segments.length} đoạn (${slug}). Đang chuẩn hóa Teencode...`);

        // Always apply offline normalization first
        let normalizedSegs = segments.map((s) => ({
          ...s,
          spokenText: normalizeTeencodeOffline(s.rawText) || s.rawText,
        }));

        // Enhance via server-side Gemini 4 Hydrogen if configured
        if (geminiConfigured) {
          try {
            const normRes = await fetchApiWithRetry('/api/ai/normalize', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ segments: normalizedSegs }),
            });
            if (normRes.ok) {
              const normData = await normRes.json();
              const map = normData.normalized || {};
              normalizedSegs = normalizedSegs.map((s) => ({
                ...s,
                spokenText: map[s.segId]?.trim() ? map[s.segId].trim() : s.spokenText,
              }));
            }
          } catch {
            // Keep deterministic offline normalization
          }
        }

        normalizedSegs = assignVoicesToSegments(
          normalizedSegs,
          job.selectedVoices,
          job.voiceAssignMode
        );

        if (cancelledJobsRef.current.has(jobId)) return;

        if (job.requireReview) {
          const readyJob: VideoJob = {
            ...job,
            titleSlug: slug,
            segments: normalizedSegs,
            stage: 'awaiting_review',
            progressPct: 45,
            statusDetail: `Chờ duyệt (${normalizedSegs.filter((s) => s.enabled).length} đoạn)`,
          };
          updateJob(jobId, () => readyJob);
          appendLog(`[Job #${jobId}] Chuẩn hóa xong — chờ bạn duyệt nội dung trước khi xuất MP4.`);
          setInspectJobId((prev) => prev || jobId);
          setSelectedSegIdx(0);
          notify(`Job #${jobId} sẵn sàng duyệt kịch bản.`, 'info');
        } else {
          const readyJob: VideoJob = {
            ...job,
            titleSlug: slug,
            segments: normalizedSegs,
            stage: 'synthesizing',
            progressPct: 50,
            statusDetail: 'Tự động chuyển sang tạo giọng đọc...',
          };
          updateJob(jobId, () => readyJob);
          await runRenderPhase(readyJob);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Lỗi chuẩn bị kịch bản';
        appendLog(`[Job #${jobId}] Lỗi: ${msg}`, 'ERROR');
        updateJob(jobId, (j) => ({
          ...j,
          stage: 'failed',
          errorMessage: msg,
          statusDetail: `Lỗi: ${msg}`,
        }));
        notify(`Job #${jobId} lỗi: ${msg}`, 'error');
      }
    },
    [appendLog, geminiConfigured, notify, runRenderPhase, updateJob]
  );

  // Deterministic Task Queue Dispatcher (FIFO or Priority, bounded by maxRenderWorkers)
  useEffect(() => {
    if (queuePaused) return;
    const maxSlots = Math.max(1, Math.min(4, maxRenderWorkers));
    const availableSlots = maxSlots - activeRunningRef.current.size;
    if (availableSlots <= 0) return;

    const queuedCandidates = jobs.filter(
      (j) =>
        j.stage === 'queued' &&
        !activeRunningRef.current.has(j.jobId) &&
        !cancelledJobsRef.current.has(j.jobId)
    );
    if (!queuedCandidates.length) return;

    const sortedCandidates = [...queuedCandidates].sort((a, b) => {
      if (queueExecutionMode === 'priority') {
        const diff = TASK_PRIORITY_WEIGHT[b.priority] - TASK_PRIORITY_WEIGHT[a.priority];
        if (diff !== 0) return diff;
      }
      return a.queueOrder - b.queueOrder;
    });

    const toStart = sortedCandidates.slice(0, availableSlots);
    toStart.forEach((job) => {
      activeRunningRef.current.add(job.jobId);
      updateJob(job.jobId, (j) => ({
        ...j,
        stage: 'scraping',
        progressPct: 12,
        statusDetail: 'Đang khởi chạy tác vụ...',
      }));
      void runIngestPhase(job).finally(() => {
        activeRunningRef.current.delete(job.jobId);
        // Trigger re-evaluation if more queued items remain
        setJobs((prev) => [...prev]);
      });
    });
  }, [jobs, maxRenderWorkers, queueExecutionMode, queuePaused, runIngestPhase, updateJob]);

  // Enqueue batch into waiting list
  const handleEnqueue = useCallback(
    (startImmediately = true) => {
      const raw = batchInput.trim();
      if (!raw) {
        notify('Hãy dán link Threads hoặc bấm "Bài Mẫu Video 1" để chạy thử.', 'warning');
        return;
      }

      const newJobs: VideoJob[] = [];
      const makeJob = (opts: { sourceUrl?: string; manualScript?: string }): VideoJob => {
        const order = nextQueueOrderRef.current++;
        const firstLine = (opts.manualScript || '').split(/\r?\n/)[0] || '';
        const slugPreview = opts.manualScript
          ? makeSlug(firstLine.replace(/^@\S+\s*(?:\|\s*\d+\s*)?:/, ''))
          : 'threads_video';
        return {
          jobId: Math.random().toString(16).slice(2, 10),
          sourceUrl: opts.sourceUrl || '',
          manualScript: opts.manualScript || '',
          titleSlug: slugPreview || 'threads_video',
          createdAt: nowStamp(),
          priority: newTaskPriority,
          queueOrder: order,
          requireReview,
          commentMode,
          maxComments,
          voiceSpeed,
          voiceAssignMode,
          selectedVoices: [...selectedVoices],
          layout: { ...layout },
          media: { ...media },
          stage: 'queued',
          progressPct: 0,
          statusDetail: `Chờ trong hàng đợi (Ưu tiên ${TASK_PRIORITY_LABELS_VI[newTaskPriority]})`,
          totalDurationSec: 0,
          segments: [],
        };
      };

      if (inputMode === 'manual') {
        const scripts = raw
          .split(/\n\s*===+\s*\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const sc of scripts) {
          newJobs.push(makeJob({ manualScript: sc }));
        }
      } else {
        const lines = raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const urls: string[] = [];
        for (const l of lines) {
          const threadsMatch = l.match(/(?:https?:\/\/)?(?:www\.|m\.)?threads\.(?:com|net)\/[^\s"'<>]+/i);
          if (threadsMatch) {
            const u = threadsMatch[0];
            urls.push(/^https?:\/\//i.test(u) ? u : `https://${u}`);
          } else if (/^https?:\/\//i.test(l)) {
            urls.push(l);
          }
        }
        if (!urls.length) {
          newJobs.push(makeJob({ manualScript: raw }));
        } else {
          for (const u of urls) {
            newJobs.push(makeJob({ sourceUrl: u }));
          }
        }
      }

      if (!startImmediately) {
        setQueuePaused(true);
      } else {
        setQueuePaused(false);
      }

      setJobs((prev) => [...prev, ...newJobs]);
      setSelectedJobId(newJobs[newJobs.length - 1].jobId);
      appendLog(
        `Đã thêm ${newJobs.length} tác vụ (Ưu tiên ${TASK_PRIORITY_LABELS_VI[newTaskPriority]}) vào ${
          startImmediately ? 'hàng đợi đang chạy' : 'danh sách chờ'
        }.`
      );
      notify(
        startImmediately
          ? `Đã thêm ${newJobs.length} tác vụ và bắt đầu xử lý theo ${
              queueExecutionMode === 'priority' ? 'độ ưu tiên' : 'thứ tự FIFO'
            }.`
          : `Đã xếp ${newJobs.length} tác vụ vào danh sách chờ.`,
        'info'
      );
    },
    [
      appendLog,
      batchInput,
      commentMode,
      inputMode,
      layout,
      maxComments,
      media,
      newTaskPriority,
      notify,
      queueExecutionMode,
      requireReview,
      selectedVoices,
      voiceAssignMode,
      voiceSpeed,
    ]
  );

  const handleLoadDemo = () => {
    setInputMode('manual');
    setBatchInput(SAMPLE_VIDEO1_SCRIPT);
    setActiveNav('queue');
    notify('Đã nạp kịch bản mẫu Video 1 (“nức nở”, “thương”...) — bấm Thêm & Chạy Ngay!', 'info');
  };

  const handleApproveAndRender = (jobId: string) => {
    const job = jobs.find((j) => j.jobId === jobId);
    if (!job) return;
    const updated: VideoJob = {
      ...job,
      layout: { ...layout },
      media: { ...media },
    };
    updateJob(jobId, () => updated);
    setActiveNav('queue');
    activeRunningRef.current.add(jobId);
    void runRenderPhase(updated).finally(() => {
      activeRunningRef.current.delete(jobId);
      setJobs((prev) => [...prev]);
    });
  };

  const handleApproveAllWaiting = () => {
    const waiting = jobs.filter((j) => j.stage === 'awaiting_review');
    if (!waiting.length) return;
    waiting.forEach((j) => {
      const updated = { ...j, layout: { ...layout }, media: { ...media } };
      updateJob(j.jobId, () => updated);
      activeRunningRef.current.add(j.jobId);
      void runRenderPhase(updated).finally(() => {
        activeRunningRef.current.delete(j.jobId);
        setJobs((prev) => [...prev]);
      });
    });
    notify(`Đã duyệt và đẩy ${waiting.length} video vào lò xuất MP4.`, 'success');
  };

  const handleChangeJobPriority = (jobId: string, priority: TaskPriority) => {
    updateJob(jobId, (j) => ({
      ...j,
      priority,
      statusDetail:
        j.stage === 'queued'
          ? `Chờ trong hàng đợi (Ưu tiên ${TASK_PRIORITY_LABELS_VI[priority]})`
          : j.statusDetail,
    }));
  };

  const handleMoveQueueJob = (jobId: string, delta: -1 | 1) => {
    setJobs((prev) => {
      const queued = prev
        .filter((j) => j.stage === 'queued')
        .sort((a, b) => {
          if (queueExecutionMode === 'priority') {
            const diff = TASK_PRIORITY_WEIGHT[b.priority] - TASK_PRIORITY_WEIGHT[a.priority];
            if (diff !== 0) return diff;
          }
          return a.queueOrder - b.queueOrder;
        });
      const idx = queued.findIndex((j) => j.jobId === jobId);
      const targetIdx = idx + delta;
      if (idx === -1 || targetIdx < 0 || targetIdx >= queued.length) return prev;

      const a = queued[idx];
      const b = queued[targetIdx];
      return prev.map((j) => {
        if (j.jobId === a.jobId) return { ...j, queueOrder: b.queueOrder, priority: b.priority };
        if (j.jobId === b.jobId) return { ...j, queueOrder: a.queueOrder, priority: a.priority };
        return j;
      });
    });
  };

  const handleRunJobNow = async (jobId: string) => {
    cancelledJobsRef.current.delete(jobId);
    if (jobSyncInFlightRef.current) {
      await jobSyncInFlightRef.current.catch(() => {});
    }
    const target = jobs.find((j) => j.jobId === jobId);
    // If re-running a terminal/interrupted cloud project, reset cloud record cleanly to avoid terminal-state update locks
    if (
      authUser &&
      target &&
      (completedOnCloudRef.current.has(jobId) ||
        (cloudSyncedProjectIdsRef.current.has(jobId) &&
          (target.stage === 'completed' ||
            target.stage === 'failed' ||
            target.stage === 'cancelled' ||
            target.stage === 'awaiting_review')))
    ) {
      await deleteProjectInCloud(authUser, jobId).catch(() => {});
      cloudSyncedProjectIdsRef.current.delete(jobId);
      completedOnCloudRef.current.delete(jobId);
      lastSyncedProjectsRef.current.delete(jobId);
      failedProjectSyncFpRef.current.delete(jobId);
    }
    setJobs((prev) => {
      const minOrder = prev.reduce((m, j) => Math.min(m, j.queueOrder), 1);
      return prev.map((j) =>
        j.jobId === jobId
          ? {
              ...j,
              stage: 'queued',
              priority: 'high',
              queueOrder: minOrder - 1,
              progressPct: 0,
              errorMessage: undefined,
              outputMp4Url: undefined,
              outputFilename: undefined,
              statusDetail: 'Ưu tiên thực thi ngay',
            }
          : j
      );
    });
    setQueuePaused(false);
  };

  const handleRemoveJob = (jobId: string) => {
    cancelledJobsRef.current.add(jobId);
    activeRunningRef.current.delete(jobId);
    setJobs((prev) => prev.filter((j) => j.jobId !== jobId));
    if (selectedJobId === jobId) setSelectedJobId(null);
    if (inspectJobId === jobId) setInspectJobId(null);
  };

  const handleClearFinished = () => {
    setJobs((prev) =>
      prev.filter((j) => j.stage !== 'completed' && j.stage !== 'failed' && j.stage !== 'cancelled')
    );
    notify('Đã dọn sạch các tác vụ đã hoàn tất / dừng.', 'info');
  };

  const handleStopAll = () => {
    jobs.forEach((j) => {
      if (j.stage !== 'completed' && j.stage !== 'failed') {
        cancelledJobsRef.current.add(j.jobId);
      }
    });
    activeRunningRef.current.clear();
    setQueuePaused(true);
    setJobs((prev) =>
      prev.map((j) =>
        j.stage === 'completed' || j.stage === 'failed'
          ? j
          : { ...j, stage: 'cancelled', statusDetail: 'Đã dừng theo yêu cầu' }
      )
    );
    appendLog('Đã dừng toàn bộ tác vụ đang chạy.', 'WARN');
    notify('Đã dừng toàn bộ lô xử lý.', 'warning');
  };

  const handleUpdateSegment = (jobId: string, segIdx: number, patch: Partial<SegmentItem>) => {
    updateJob(jobId, (j) => {
      const nextSegs = j.segments.map((s, i) => (i === segIdx ? { ...s, ...patch } : s));
      return { ...j, segments: nextSegs };
    });
  };

  const handleMoveSegment = (jobId: string, segIdx: number, delta: number) => {
    updateJob(jobId, (j) => {
      const target = segIdx + delta;
      if (segIdx <= 0 || target < 1 || target >= j.segments.length) return j;
      const copy = [...j.segments];
      const tmp = copy[segIdx];
      copy[segIdx] = copy[target];
      copy[target] = tmp;
      return { ...j, segments: copy };
    });
    setSelectedSegIdx((idx) => Math.max(1, idx + delta));
  };

  const handleRenormalizeJob = async (jobId: string) => {
    const job = jobs.find((j) => j.jobId === jobId);
    if (!job) return;
    let nextSegs = job.segments.map((s) => ({
      ...s,
      spokenText: normalizeTeencodeOffline(s.rawText) || s.rawText,
    }));

    if (geminiConfigured) {
      try {
        const res = await fetch('/api/ai/normalize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ segments: nextSegs }),
        });
        if (res.ok) {
          const data = await res.json();
          const map = data.normalized || {};
          nextSegs = nextSegs.map((s) => ({
            ...s,
            spokenText: map[s.segId]?.trim() ? map[s.segId].trim() : s.spokenText,
          }));
        }
      } catch {
        // Fallback already applied
      }
    }
    updateJob(jobId, (j) => ({ ...j, segments: nextSegs }));
    notify('Đã bung lại toàn bộ từ viết tắt cho kịch bản.', 'success');
  };

  const handlePreviewVoice = async (text: string, voiceId: string) => {
    const voice = VOICE_OPTIONS.find((v) => v.id === voiceId) || VOICE_OPTIONS[0];
    try {
      const res = await fetch('/api/tts/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          prebuiltName: voice.prebuiltName,
          stylePrompt: voice.stylePrompt,
          speed: voiceSpeed,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Không thể phát giọng thử.');
      }
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
      const mime = data.mimeType || 'audio/mpeg';
      const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
      audioPreviewRef.current = audio;
      await audio.play();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Lỗi phát giọng thử.', 'error');
    }
  };

  const handleApplyPreset = () => {
    const preset = presets.find((p) => p.id === selectedPresetId);
    if (!preset) return;
    setCommentMode(preset.commentMode);
    setMaxComments(preset.maxComments);
    setVoiceSpeed(preset.voiceSpeed);
    setVoiceAssignMode(preset.voiceAssignMode);
    setSelectedVoices([...preset.selectedVoices]);
    setLayout({ ...preset.layout });
    setMedia({ ...preset.media });
    notify(`Đã nạp Preset: ${preset.name}`, 'success');
  };

  const handleSavePreset = (name: string) => {
    const newPreset: PresetProfile = {
      id: `preset_${Date.now()}`,
      name,
      commentMode,
      maxComments,
      voiceSpeed,
      voiceAssignMode,
      selectedVoices: [...selectedVoices],
      layout: { ...layout },
      media: { ...media },
    };
    setPresets((prev) => [...prev, newPreset]);
    setSelectedPresetId(newPreset.id);
    if (authUser) {
      void (async () => {
        if (!hasWorkspaceDocRef.current && latestStateRef.current) {
          await persistWorkspaceSerialized(
            authUser,
            latestStateRef.current.workspace,
            JSON.stringify(latestStateRef.current.workspace)
          );
        }
        await savePresetToCloud(authUser, newPreset, false);
        cloudSyncedPresetIdsRef.current.add(newPreset.id);
      })().catch(() => {});
    }
    notify(`Đã lưu Preset “${name}”${authUser ? ' lên đám mây' : ''}.`, 'success');
  };

  const activeInspectJob = useMemo(
    () => jobs.find((j) => j.jobId === inspectJobId) || jobs.find((j) => j.segments.length > 0) || null,
    [inspectJobId, jobs]
  );

  const selectedQueueJob = useMemo(
    () => jobs.find((j) => j.jobId === selectedJobId) || null,
    [jobs, selectedJobId]
  );

  const stageVideoJob = useMemo(() => {
    if (selectedQueueJob?.outputMp4Url) return selectedQueueJob;
    return jobs.find((j) => j.stage === 'completed' && Boolean(j.outputMp4Url)) || selectedQueueJob;
  }, [jobs, selectedQueueJob]);

  const stagePreviewSegment = useMemo(() => {
    if (activeNav === 'inspector' && activeInspectJob?.segments[selectedSegIdx]) {
      return activeInspectJob.segments[selectedSegIdx];
    }
    if (selectedQueueJob?.segments[0]) {
      return selectedQueueJob.segments[0];
    }
    return DEFAULT_PREVIEW_SEGMENT;
  }, [activeInspectJob, activeNav, selectedQueueJob, selectedSegIdx]);

  const activeCount = jobs.filter((j) =>
    ['queued', 'scraping', 'normalizing', 'synthesizing', 'rendering'].includes(j.stage)
  ).length;
  const reviewCount = jobs.filter((j) => j.stage === 'awaiting_review').length;

  const filteredLogs = useMemo(() => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) => l.message.toLowerCase().includes(q));
  }, [logFilter, logs]);

  const quickCommands = [
    { id: 'demo', label: 'Nạp bài mẫu Video 1 (“nức nở”, “thương”...)', run: handleLoadDemo },
    { id: 'enqueue', label: 'Chạy tạo video đa luồng ngay', run: () => handleEnqueue(true) },
    { id: 'approve', label: 'Duyệt tất cả bài đang chờ', run: handleApproveAllWaiting },
    { id: 'keep', label: 'Mở đồng bộ Ghi chú Google Drive', run: () => setActiveNav('keep') },
    { id: 'theme', label: 'Chuyển giao diện Sáng / Tối', run: () => setDarkMode((d) => !d) },
  ].filter((c) => c.label.toLowerCase().includes(cmdQuery.trim().toLowerCase()));

  const navItems: Array<{ key: NavKey; section: string; label: string; icon: React.ReactNode; count?: number }> = [
    { key: 'queue', section: 'Sản Xuất', label: 'Tạo Lô · Hàng Đợi', icon: <Layers className="w-4 h-4" />, count: activeCount },
    { key: 'inspector', section: 'Sản Xuất', label: 'Duyệt Kịch Bản', icon: <Edit3 className="w-4 h-4" />, count: reviewCount },
    { key: 'voices', section: 'Cấu Hình Studio', label: 'Giọng Đọc AI', icon: <Volume2 className="w-4 h-4" /> },
    { key: 'media', section: 'Cấu Hình Studio', label: 'Nguồn Video · Nhạc', icon: <FolderOpen className="w-4 h-4" /> },
    { key: 'keep', section: 'Cấu Hình Studio', label: 'Ghi Chú Google Drive', icon: <StickyNote className="w-4 h-4" /> },
    { key: 'settings', section: 'Cấu Hình Studio', label: 'Cài Đặt · Đa Luồng', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            title="Thu gọn / mở rộng thanh điều hướng"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0 font-display">
            Threads Studio Pro
          </span>
          <span className="hidden md:inline text-xs text-zinc-400 whitespace-nowrap">
            1080×1920 MP4
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto">
          <select
            value={selectedPresetId}
            onChange={(e) => setSelectedPresetId(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 max-w-[230px]"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleApplyPreset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Nạp Preset
          </button>
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            Lệnh nhanh (Ctrl+K)
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            {darkMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {darkMode ? 'Giao diện tối' : 'Giao diện sáng'}
          </button>

          {authUser ? (
            <div className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 whitespace-nowrap shrink-0">
              {authUser.photoURL && (
                <img
                  src={authUser.photoURL}
                  alt=""
                  className="w-5 h-5 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              )}
              <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 max-w-[140px] truncate">
                {authUser.email || authUser.displayName || 'Google'}
              </span>
              <button
                type="button"
                onClick={handleManualCloudSave}
                title="Lưu toàn bộ dự án & cấu hình lên Google"
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded ${
                  cloudSyncStatus === 'error'
                    ? 'text-red-500 hover:bg-red-500/10'
                    : cloudSyncStatus === 'saving'
                    ? 'text-blue-500'
                    : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                }`}
              >
                {cloudSyncStatus === 'saving' ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Đang lưu...
                  </>
                ) : cloudSyncStatus === 'error' ? (
                  <>
                    <CloudOff className="w-3 h-3" />
                    Thử lưu lại
                  </>
                ) : (
                  <>
                    {cloudSyncStatus === 'saved' ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Cloud className="w-3 h-3" />
                    )}
                    Đã lưu
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleHeaderGoogleLogout}
                title="Đăng xuất tài khoản Google"
                className="p-1 rounded text-zinc-500 hover:text-red-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleHeaderGoogleLogin}
              disabled={authLoading}
              title="Đăng nhập Google để tự động lưu tất cả dự án, preset và cấu hình"
              className="gsi-material-button !h-8 !px-2.5 !text-xs shrink-0"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper !gap-2">
                <div className="gsi-material-button-icon !w-4 !h-4 !min-w-4">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {authLoading ? 'Đang kết nối...' : 'Đăng nhập Google'}
                </span>
              </div>
            </button>
          )}
        </div>
      </header>

      {/* Main 3-Zone Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 p-3 gap-3">
        {/* Left Navigation Rail */}
        <nav
          className={`${
            sidebarCollapsed ? 'w-14' : 'w-56'
          } shrink-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-2 flex flex-col gap-1 transition-all duration-150`}
        >
          {['Sản Xuất', 'Cấu Hình Studio'].map((sec) => (
            <div key={sec} className="mb-2">
              {!sidebarCollapsed && (
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  {sec}
                </div>
              )}
              <div className="space-y-0.5">
                {navItems
                  .filter((item) => item.section === sec)
                  .map((item) => {
                    const active = activeNav === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setActiveNav(item.key)}
                        title={item.label}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {item.icon}
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </span>
                        {!sidebarCollapsed && item.count !== undefined && item.count > 0 && (
                          <span className="font-mono tabular-nums text-[11px] opacity-90">
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        {/* Center Task Workspace */}
        <main className="flex-1 min-w-0 overflow-y-auto pr-1">
          {activeNav === 'queue' && (
            <QueueWorkspace
              inputMode={inputMode}
              onInputModeChange={setInputMode}
              batchInput={batchInput}
              onBatchInputChange={setBatchInput}
              commentMode={commentMode}
              onCommentModeChange={setCommentMode}
              maxComments={maxComments}
              onMaxCommentsChange={setMaxComments}
              voiceSpeed={voiceSpeed}
              onVoiceSpeedChange={setVoiceSpeed}
              newTaskPriority={newTaskPriority}
              onNewTaskPriorityChange={setNewTaskPriority}
              hideUsername={layout.hideUsername}
              onHideUsernameChange={(v) => setLayout((l) => ({ ...l, hideUsername: v }))}
              requireReview={requireReview}
              onRequireReviewChange={setRequireReview}
              jobs={jobs}
              selectedJobId={selectedJobId}
              onSelectJob={(jid) => {
                setSelectedJobId(jid);
                const found = jobs.find((j) => j.jobId === jid);
                if (found?.outputMp4Url) setStageTab('video');
              }}
              queueExecutionMode={queueExecutionMode}
              onQueueExecutionModeChange={setQueueExecutionMode}
              queuePaused={queuePaused}
              onToggleQueuePaused={() => setQueuePaused((p) => !p)}
              maxRenderWorkers={maxRenderWorkers}
              onChangeMaxRenderWorkers={setMaxRenderWorkers}
              onLoadDemo={handleLoadDemo}
              onOpenKeepImport={() => setActiveNav('keep')}
              onEnqueue={handleEnqueue}
              onInspectJob={(jid) => {
                setInspectJobId(jid);
                setSelectedSegIdx(0);
                setActiveNav('inspector');
              }}
              onApproveAllWaiting={handleApproveAllWaiting}
              onWatchJob={(jid) => {
                setSelectedJobId(jid);
                setStageTab('video');
                stageSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }}
              onStopAll={handleStopAll}
              onChangeJobPriority={handleChangeJobPriority}
              onMoveQueueJob={handleMoveQueueJob}
              onRunJobNow={handleRunJobNow}
              onRemoveJob={handleRemoveJob}
              onClearFinished={handleClearFinished}
            />
          )}

          {activeNav === 'inspector' && (
            <ScriptInspector
              jobs={jobs}
              activeJob={activeInspectJob}
              selectedSegIdx={selectedSegIdx}
              onSelectJob={(jid) => {
                setInspectJobId(jid);
                setSelectedSegIdx(0);
              }}
              onSelectSegIdx={setSelectedSegIdx}
              onUpdateSegment={handleUpdateSegment}
              onMoveSegment={handleMoveSegment}
              onRenormalizeJob={handleRenormalizeJob}
              onApproveAndRender={handleApproveAndRender}
              onPreviewSegmentVoice={handlePreviewVoice}
            />
          )}

          {activeNav === 'voices' && (
            <VoiceStudio
              selectedVoices={selectedVoices}
              onSelectedVoicesChange={setSelectedVoices}
              voiceAssignMode={voiceAssignMode}
              onVoiceAssignModeChange={setVoiceAssignMode}
              voiceSpeed={voiceSpeed}
              onAuditionVoice={handlePreviewVoice}
            />
          )}

          {activeNav === 'media' && (
            <MediaSourcePanel
              media={media}
              subEnabled={layout.subEnabled}
              onMediaChange={setMedia}
              onSubEnabledChange={(v) => setLayout((l) => ({ ...l, subEnabled: v }))}
              onSavePreset={handleSavePreset}
            />
          )}

          {activeNav === 'keep' && (
            <GoogleKeepPanel
              currentScriptText={batchInput}
              onImportScript={(txt, title) => {
                setInputMode('manual');
                setBatchInput(txt);
                setActiveNav('queue');
                notify(
                  `Đã nhập ghi chú${title ? ` “${title}”` : ''} từ Google Drive vào kịch bản.`,
                  'success'
                );
              }}
              onNotify={notify}
            />
          )}

          {activeNav === 'settings' && (
            <ConcurrencySettings
              maxAiWorkers={maxAiWorkers}
              maxTtsWorkers={maxTtsWorkers}
              maxRenderWorkers={maxRenderWorkers}
              ffmpegAvailable={ffmpegAvailable}
              geminiConfigured={geminiConfigured}
              onChangeWorkers={(patch) => {
                if (patch.maxAiWorkers !== undefined) setMaxAiWorkers(patch.maxAiWorkers);
                if (patch.maxTtsWorkers !== undefined) setMaxTtsWorkers(patch.maxTtsWorkers);
                if (patch.maxRenderWorkers !== undefined) setMaxRenderWorkers(patch.maxRenderWorkers);
              }}
              onSaveSettings={() => notify('Đã lưu cấu hình đa luồng.', 'success')}
            />
          )}
        </main>

        {/* Right Persistent 9:16 Stage */}
        <div ref={stageSectionRef} className="w-full lg:w-[340px] xl:w-[380px] shrink-0">
          <StagePreview
            layout={layout}
            media={media}
            previewSegment={stagePreviewSegment}
            activeJob={stageVideoJob}
            activeTab={stageTab}
            onTabChange={setStageTab}
            onLayoutChange={setLayout}
            onResetLayout={() => setLayout({ ...DEFAULT_LAYOUT })}
            onRerenderJob={(jid) => void handleRunJobNow(jid)}
            onNotify={notify}
          />
        </div>
      </div>

      {/* Collapsible Multi-Threaded Activity Log */}
      <section className="mx-3 mb-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shrink-0">
        <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setLogOpen((o) => !o)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
          >
            {logOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            Nhật Ký Xử Lý Đa Luồng ({logs.length})
          </button>

          <div className="flex items-center gap-2">
            {logOpen && (
              <input
                type="text"
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                placeholder="Lọc nhật ký..."
                className="px-2.5 py-1 text-xs rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 w-44"
              />
            )}
            <button
              type="button"
              onClick={() => setLogs([])}
              className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 px-2 py-1"
            >
              Xóa nhật ký
            </button>
          </div>
        </div>

        {logOpen && (
          <div className="h-28 overflow-y-auto px-4 py-2 font-mono text-[11px] space-y-1 bg-zinc-50 dark:bg-zinc-950/70">
            {filteredLogs.length === 0 ? (
              <p className="text-zinc-400">Chưa có nhật ký xử lý.</p>
            ) : (
              filteredLogs.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2.5">
                  <span className="text-zinc-400 tabular-nums shrink-0">{entry.timestamp}</span>
                  <span
                    className={`shrink-0 font-semibold ${
                      entry.level === 'ERROR'
                        ? 'text-red-500'
                        : entry.level === 'WARN'
                        ? 'text-amber-500'
                        : 'text-blue-500'
                    }`}
                  >
                    {entry.level}
                  </span>
                  <span className="text-zinc-700 dark:text-zinc-300 break-words">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Command Palette Modal */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-24 p-4"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-zinc-200 dark:border-zinc-800">
              <Search className="w-4 h-4 text-zinc-400" />
              <input
                autoFocus
                type="text"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Gõ lệnh nhanh (nạp mẫu, duyệt tất cả, Google Drive...)"
                className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {quickCommands.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => {
                    cmd.run();
                    setCmdOpen(false);
                    setCmdQuery('');
                  }}
                  className="w-full text-left px-4 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  {cmd.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-3.5 py-2.5 rounded-lg border text-xs font-medium shadow-md ${
              t.variant === 'success'
                ? 'bg-emerald-950 border-emerald-700 text-emerald-100'
                : t.variant === 'error'
                ? 'bg-red-950 border-red-700 text-red-100'
                : t.variant === 'warning'
                ? 'bg-amber-950 border-amber-700 text-amber-100'
                : 'bg-zinc-900 border-zinc-700 text-zinc-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
