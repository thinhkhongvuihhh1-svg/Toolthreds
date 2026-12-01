import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDownToLine,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { getAccessToken, googleSignIn, initAuth, logoutGoogle } from '../lib/firebase';
import { CloudNote } from '../types/studio';

interface GoogleKeepPanelProps {
  currentScriptText: string;
  onImportScript: (scriptText: string, title?: string) => void;
  onNotify: (msg: string, variant?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const GoogleKeepPanel: React.FC<GoogleKeepPanelProps> = ({
  currentScriptText,
  onImportScript,
  onNotify,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [notes, setNotes] = useState<CloudNote[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  // Create note state
  const [newTitle, setNewTitle] = useState('Kịch bản Threads mới');
  const [newBody, setNewBody] = useState('');
  const [creating, setCreating] = useState(false);

  // Explicit confirmation dialog state for destructive/mutating operations
  const [pendingDeleteNote, setPendingDeleteNote] = useState<CloudNote | null>(null);
  const [pendingSaveOverwrite, setPendingSaveOverwrite] = useState(false);

  const fetchNotes = async () => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingNotes(true);
    setApiNotice(null);
    try {
      const res = await fetch('/api/drive/notes', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        const errMsg =
          data?.error?.message || data?.error || 'Không thể tải ghi chú từ Google Drive.';
        setApiNotice(errMsg);
        return;
      }
      setNotes(Array.isArray(data.notes) ? data.notes : []);
    } catch (err: unknown) {
      setApiNotice(err instanceof Error ? err.message : 'Lỗi kết nối Google Drive.');
    } finally {
      setLoadingNotes(false);
    }
  };

  useEffect(() => {
    const unsub = initAuth(
      (u) => {
        setUser(u);
        setNeedsAuth(false);
        void fetchNotes();
      },
      (u) => {
        setUser(u);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setApiNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setNeedsAuth(false);
      onNotify(
        `Đã kết nối Google Drive (${result.user.email || 'Tài khoản Google'}).`,
        'success'
      );
      await fetchNotes();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Đăng nhập Google thất bại.';
      setApiNotice(msg);
      onNotify(msg, 'warning');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutGoogle();
    setUser(null);
    setNeedsAuth(true);
    setNotes([]);
    setApiNotice(null);
    onNotify('Đã đăng xuất tài khoản Google.', 'info');
  };

  const handleConfirmCreateNote = async () => {
    setPendingSaveOverwrite(false);
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    const content = (newBody || currentScriptText).trim();
    if (!content) {
      onNotify('Chưa có nội dung kịch bản để lưu lên Google Drive.', 'warning');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/drive/notes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: newTitle.trim() || 'Kịch bản Threads Studio',
          text: content,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || data?.error || 'Không thể tạo ghi chú mới.');
      }
      onNotify('Đã lưu kịch bản thành ghi chú mới trên Google Drive.', 'success');
      setNewBody('');
      await fetchNotes();
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu ghi chú Google Drive.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDeleteNote = async () => {
    if (!pendingDeleteNote) return;
    const noteToDelete = pendingDeleteNote;
    setPendingDeleteNote(null);

    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    try {
      const res = await fetch(`/api/drive/notes/${encodeURIComponent(noteToDelete.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error?.message || data?.error || 'Không thể xóa ghi chú.');
      }
      setNotes((prev) => prev.filter((n) => n.id !== noteToDelete.id));
      onNotify('Đã xóa ghi chú khỏi Google Drive.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi xóa ghi chú Google Drive.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Auth & Header */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-amber-500" />
              Đồng Bộ Ghi Chú Kịch Bản (Google Drive)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Đăng nhập bằng tài khoản Google cá nhân để lưu và nhập ghi chú kịch bản trực tiếp từ Google Drive (thay thế Google Keep API vốn chỉ hỗ trợ Workspace Enterprise).
            </p>
          </div>

          {needsAuth ? (
            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoggingIn ? 'Đang kết nối...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-600 dark:text-zinc-300">
                {user?.email || 'Đã kết nối Google'}
              </span>
              <button
                type="button"
                onClick={fetchNotes}
                disabled={loadingNotes}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingNotes ? 'animate-spin' : ''}`} />
                Tải ghi chú
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <LogOut className="w-3.5 h-3.5" />
                Đăng xuất
              </button>
            </div>
          )}
        </div>

        {apiNotice && (
          <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{apiNotice}</p>
          </div>
        )}
      </section>

      {/* Save Script to Drive */}
      {!needsAuth && (
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
          <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            Lưu Kịch Bản Lên Google Drive
          </h3>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Tiêu đề ghi chú..."
            className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100"
          />
          <textarea
            rows={3}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder={
              currentScriptText
                ? 'Để trống để lưu trực tiếp nội dung đang nhập ở Hàng Đợi, hoặc nhập nội dung mới...'
                : 'Nhập nội dung ghi chú kịch bản...'
            }
            className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100"
          />
          <button
            type="button"
            disabled={creating}
            onClick={() => setPendingSaveOverwrite(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Lưu Ghi Chú Vào Google Drive
          </button>
        </section>
      )}

      {/* Notes List */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
          Danh Sách Ghi Chú Kịch Bản ({notes.length})
        </h3>
        {loadingNotes ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Đang tải danh sách ghi chú...
          </div>
        ) : notes.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 py-6 text-center">
            {needsAuth
              ? 'Đăng nhập bằng Google để lưu và nạp ghi chú kịch bản từ Google Drive.'
              : 'Chưa có ghi chú kịch bản nào được lưu từ ứng dụng trên Google Drive.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {notes.map((note) => (
              <div
                key={note.id}
                className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {note.title || 'Ghi chú không tiêu đề'}
                  </h4>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 whitespace-pre-wrap line-clamp-4">
                    {note.content || '(Ghi chú trống)'}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    disabled={!note.content}
                    onClick={() => onImportScript(note.content, note.title)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    Nạp vào Kịch Bản
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteNote(note)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Explicit Confirmation Modal for Creating/Saving to Drive */}
      {pendingSaveOverwrite && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Xác nhận tạo ghi chú mới trên Google Drive?
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Ứng dụng sẽ tạo một tệp ghi chú mới có tên{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">
                “{newTitle.trim() || 'Kịch bản Threads Studio'}”
              </strong>{' '}
              trong tài khoản Google Drive của bạn.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingSaveOverwrite(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmCreateNote}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Xác nhận lưu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal for Deleting Drive Note */}
      {pendingDeleteNote && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">
              Xác nhận xóa ghi chú Google Drive?
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Bạn có chắc chắn muốn xóa vĩnh viễn ghi chú{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">
                “{pendingDeleteNote.title || pendingDeleteNote.id}”
              </strong>{' '}
              khỏi Google Drive? Hành động này không thể hoàn tác.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteNote(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteNote}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white"
              >
                Xóa vĩnh viễn
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
