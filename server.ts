import 'dotenv/config';
import express, { Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { createServer as createViteServer } from 'vite';

const execFileAsync = promisify(execFile);

function runFfmpeg(args: string[], timeoutMs = 180000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrTail = '';
    const MAX_TAIL = 16384;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`FFmpeg timeout sau ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stderr.on('data', (chunk: Buffer) => {
      stderrTail += chunk.toString('utf8');
      if (stderrTail.length > MAX_TAIL) {
        stderrTail = stderrTail.slice(-MAX_TAIL);
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        const msg = stderrTail.trim().split('\n').slice(-4).join(' | ') || `FFmpeg exited with code ${code}`;
        reject(new Error(msg));
      }
    });
  });
}

const PORT = 3000;
const ROOT_DIR = process.cwd();
const ASSETS_DIR = path.resolve(ROOT_DIR, 'public', 'assets', 'aistudio');
const OUTPUT_ROOT = path.resolve(ROOT_DIR, '.outputs');
const CANVAS_W = 1080;
const CANVAS_H = 1920;
let geminiTtsCooldownUntil = 0;
let geminiNormCooldownUntil = 0;

fs.mkdirSync(OUTPUT_ROOT, { recursive: true });

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function resolveAssetPath(assetUrl: string): string | null {
  if (!assetUrl || typeof assetUrl !== 'string') return null;
  const cleanRel = assetUrl.replace(/^\/+/, '');
  if (!cleanRel.startsWith('assets/aistudio/')) return null;
  const candidate = path.resolve(ROOT_DIR, 'public', cleanRel);
  if (!candidate.startsWith(ASSETS_DIR + path.sep)) return null;
  if (!fs.existsSync(candidate)) return null;
  return candidate;
}

function isAllowedThreadsUrl(rawUrl: string): URL | null {
  try {
    let normalized = rawUrl.trim();
    if (!/^https?:\/\//i.test(normalized) && /^(?:www\.|m\.)?threads\.(?:com|net)\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (net.isIP(host)) return null;
    if (
      host === 'threads.com' ||
      host === 'www.threads.com' ||
      host === 'm.threads.com' ||
      host === 'threads.net' ||
      host === 'www.threads.net' ||
      host === 'm.threads.net'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function probeDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', filePath],
      { timeout: 10000, maxBuffer: 8 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout);
    const dur = parseFloat(parsed?.format?.duration);
    return Number.isFinite(dur) && dur > 0 ? dur : 4.0;
  } catch {
    return 4.0;
  }
}

async function checkFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

function wavDurationFromBuffer(buf: Buffer): number {
  if (buf.length < 44) return 1.5;
  const sampleRate = buf.readUInt32LE(24) || 24000;
  const byteRate = buf.readUInt32LE(28) || sampleRate * 2;
  const dataBytes = Math.max(0, buf.length - 44);
  return Math.max(0.4, dataBytes / byteRate);
}

async function normalizeAudioWithSpeed(
  inputPath: string,
  outputMp3: string,
  speed: number,
  isRawPcm: boolean
): Promise<number> {
  const clamped = Math.max(0.65, Math.min(1.85, Number(speed) || 1.0));
  const filters: string[] = [];
  if (Math.abs(clamped - 1.0) > 0.02) {
    filters.push(`atempo=${clamped.toFixed(3)}`);
  }
  filters.push('aresample=44100');

  const inputArgs = isRawPcm
    ? ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', inputPath]
    : ['-i', inputPath];

  await runFfmpeg(
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostats',
      '-y',
      ...inputArgs,
      '-af',
      filters.join(','),
      '-ar',
      '44100',
      '-ac',
      '2',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      outputMp3,
    ],
    30000
  );
  return probeDuration(outputMp3);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function isAllowedCdnImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (net.isIP(h)) return false;
    return (
      h.endsWith('.cdninstagram.com') ||
      h.endsWith('.fbcdn.net') ||
      h.endsWith('.threads.com') ||
      h.endsWith('.threads.net')
    );
  } catch {
    return false;
  }
}

async function fetchCdnImageAsDataUrl(rawUrl: string): Promise<string> {
  if (!rawUrl || !isAllowedCdnImageUrl(rawUrl)) return '';
  try {
    const r = await fetch(rawUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return '';
    const ct = r.headers.get('content-type') || 'image/jpeg';
    if (!ct.startsWith('image/')) return '';
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) return '';
    return `data:${ct.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  // 1. Health & capabilities
  app.get('/api/health', async (_req: Request, res: Response) => {
    const ffmpegOk = await checkFfmpeg();
    const geminiConfigured = Boolean(getAiClient());
    res.json({
      ok: true,
      ffmpeg: ffmpegOk,
      geminiConfigured,
    });
  });

  // 2. Threads public URL extractor (SSRF-guarded)
  app.post('/api/threads/scrape', async (req: Request, res: Response) => {
    const rawUrl = String(req.body?.url || '');
    const maxComments = Math.max(1, Math.min(20, Number(req.body?.maxComments) || 6));
    const commentMode = String(req.body?.commentMode || 'top_likes_with_author');
    const parsedUrl = isAllowedThreadsUrl(rawUrl);
    if (!parsedUrl) {
      res.status(400).json({
        error: 'URL không hợp lệ. Chỉ chấp nhận đường dẫn threads.com hoặc threads.net.',
      });
      return;
    }

    try {
      let currentUrl = parsedUrl.toString();

      // Threads /share/... links only resolve via HTTP 302 when queried with a link-preview crawler UA
      if (parsedUrl.pathname.startsWith('/share/')) {
        for (let hop = 0; hop < 4; hop++) {
          const botResp = await fetch(currentUrl, {
            headers: {
              'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
              Accept: 'text/html',
            },
            redirect: 'manual',
            signal: AbortSignal.timeout(10000),
          });
          if (botResp.status >= 300 && botResp.status < 400) {
            const loc = botResp.headers.get('location');
            if (!loc) break;
            const nextParsed = isAllowedThreadsUrl(new URL(loc, currentUrl).toString());
            if (!nextParsed) {
              res.status(400).json({ error: 'Chuyển hướng URL không hợp lệ ngoài miền Threads.' });
              return;
            }
            currentUrl = nextParsed.toString();
            continue;
          }
          break;
        }
      }

      // Clean tracking query params on canonical post URL so Threads serves full SSR payload
      const cleanCanonical = new URL(currentUrl);
      if (cleanCanonical.pathname.includes('/post/')) {
        cleanCanonical.search = '';
        currentUrl = cleanCanonical.toString();
      }

      let resp: globalThis.Response | null = null;
      for (let hop = 0; hop < 4; hop++) {
        resp = await fetch(currentUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
            'Sec-Fetch-Site': 'none',
            'Sec-Fetch-Mode': 'navigate',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          const nextParsed = isAllowedThreadsUrl(new URL(loc, currentUrl).toString());
          if (!nextParsed) {
            res.status(400).json({ error: 'Chuyển hướng URL không hợp lệ ngoài miền Threads.' });
            return;
          }
          currentUrl = nextParsed.toString();
          continue;
        }
        break;
      }

      if (!resp) {
        res.status(502).json({ error: 'Không nhận được phản hồi từ Threads.' });
        return;
      }

      const parseThreadsHtml = (html: string) => {
        const items: Array<{
          username: string;
          avatarUrl: string;
          text: string;
          likes: number;
          replies: number;
          reposts: number;
        }> = [];
        const seen = new Set<string>();

        const walk = (node: unknown) => {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) {
            for (const item of node) walk(item);
            return;
          }
          const obj = node as Record<string, unknown>;
          const post = (obj.post && typeof obj.post === 'object'
            ? obj.post
            : obj) as Record<string, unknown>;

          if (post.user && typeof post.user === 'object') {
            const user = post.user as Record<string, unknown>;
            const username = String(user.username || '');
            const caption = post.caption as Record<string, unknown> | undefined;
            let text = caption && typeof caption.text === 'string' ? caption.text : '';
            if (!text && post.text_post_app_info && typeof post.text_post_app_info === 'object') {
              const info = post.text_post_app_info as Record<string, unknown>;
              const tf = info.text_fragments as Record<string, unknown> | undefined;
              const frags = Array.isArray(tf?.fragments) ? tf.fragments : [];
              text = frags
                .map((f) =>
                  f && typeof f === 'object' ? String((f as Record<string, unknown>).plaintext || '') : ''
                )
                .join('');
            }
            if (!text && typeof post.accessibility_caption === 'string') {
              text = post.accessibility_caption;
            }
            text = text.trim();
            const dedup = `${username}:${text.slice(0, 48)}`;
            if (username && text && !seen.has(dedup)) {
              seen.add(dedup);
              const info = (post.text_post_app_info || {}) as Record<string, unknown>;
              items.push({
                username,
                avatarUrl: String(user.profile_pic_url || ''),
                text,
                likes: Number(post.like_count || 0),
                replies: Number(info.direct_reply_count || 0),
                reposts: Number(info.repost_count || 0) + Number(info.quote_count || 0),
              });
            }
          }
          for (const [k, val] of Object.entries(obj)) {
            if (k === 'relatedPosts' || k === 'related_posts') continue;
            walk(val);
          }
        };

        const scriptMatches = html.matchAll(
          /<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/gi
        );
        for (const m of scriptMatches) {
          const rawJson = m[1];
          if (rawJson.includes('thread_items') || rawJson.includes('text_post_app_info')) {
            try {
              walk(JSON.parse(rawJson));
            } catch {
              // ignore malformed chunk
            }
          }
        }

        if (items.length === 0) {
          const ogDesc = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i);
          const ogTitle = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
          if (ogDesc?.[1]) {
            const decodedTitle = decodeHtmlEntities(ogTitle?.[1] || '');
            const handleMatch = decodedTitle.match(/@([a-zA-Z0-9._]+)/);
            items.push({
              username: handleMatch?.[1] || 'threads_author',
              avatarUrl: '',
              text: decodeHtmlEntities(ogDesc[1]),
              likes: 1200,
              replies: 42,
              reposts: 18,
            });
          }
        }
        return items;
      };

      const html = await resp.text();
      let extracted = parseThreadsHtml(html);

      // If Chrome UA returned an empty CSR shell, re-fetch canonical URL using crawler UA
      if (extracted.length === 0) {
        const botPageResp = await fetch(currentUrl, {
          headers: {
            'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(12000),
        });
        if (botPageResp.ok) {
          const botHtml = await botPageResp.text();
          extracted = parseThreadsHtml(botHtml);
        }
      }

      if (extracted.length === 0) {
        res.status(422).json({
          error:
            'Threads không trả về nội dung công khai cho liên kết này (bài riêng tư hoặc bị giới hạn). Hãy thử link bài viết khác hoặc chuyển sang tab "Tự Nhập Kịch Bản".',
        });
        return;
      }

      const root = extracted[0];
      let replies = extracted.slice(1);
      if (commentMode === 'author_only') {
        replies = replies.filter((r) => r.username === root.username);
      } else if (commentMode === 'top_likes_no_author') {
        replies = replies
          .filter((r) => r.username !== root.username)
          .sort((a, b) => b.likes - a.likes);
      } else {
        replies = replies.sort((a, b) => b.likes - a.likes);
      }

      const selectedItems = [root, ...replies.slice(0, maxComments)];
      const avatarDataUrls = await Promise.all(
        selectedItems.map((it) => fetchCdnImageAsDataUrl(it.avatarUrl))
      );

      const combined = selectedItems.map((item, idx) => ({
        segId: idx === 0 ? 'root' : `cmt_${String(idx).padStart(2, '0')}`,
        isRootPost: idx === 0,
        username: item.username,
        avatarUrl: avatarDataUrls[idx] || undefined,
        rawText: item.text,
        spokenText: item.text,
        likes: item.likes,
        replies: item.replies,
        reposts: item.reposts,
        enabled: true,
        voiceId: '',
        durationSec: 0,
        startSec: 0,
        endSec: 0,
      }));

      res.json({ segments: combined, resolvedUrl: currentUrl });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối Threads';
      res.status(502).json({ error: `Không thể lấy bài Threads: ${msg}` });
    }
  });

  // 3. Gemini AI Vietnamese teencode & slang normalization
  app.post('/api/ai/normalize', async (req: Request, res: Response) => {
    const segments = Array.isArray(req.body?.segments) ? req.body.segments : [];
    if (!segments.length) {
      res.status(400).json({ error: 'Thiếu danh sách đoạn nội dung cần chuẩn hóa.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY chưa được cấu hình trong Settings > Secrets.',
      });
      return;
    }

    try {
      const payload = segments.map((s: { segId: string; rawText: string }) => ({
        segId: String(s.segId),
        rawText: String(s.rawText || ''),
      }));

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        {
          text:
            'Bạn là biên tập viên lời đọc TTS tiếng Việt chuyên nghiệp cho video đọc bình luận Threads.\n' +
            'Nhiệm vụ:\n' +
            '1. Bung toàn bộ từ viết tắt, teencode, tiếng lóng sang tiếng Việt chuẩn tự nhiên để đọc thành tiếng ' +
            '(ví dụ: ko->không, đc->được, nc->nước, nnay->như này, vl->vãi luôn, vcl->vãi chưởng, t->tôi, mn->mọi người).\n' +
            '2. Giữ nguyên giọng điệu đời thường của người viết, KHÔNG tóm tắt, KHÔNG bịa thêm ý.\n' +
            '3. Bỏ toàn bộ ký hiệu mặt cười (:))), =))), emoji) để máy đọc TTS trôi chảy.\n' +
            '4. Nếu đoạn có đính kèm ảnh chụp màn hình đoạn chat/meme, đọc bổ sung ngắn gọn ý chính trong ảnh.\n\n' +
            'Dữ liệu đầu vào:\n' +
            JSON.stringify(payload),
        },
      ];

      for (const s of segments.slice(0, 2)) {
        if (typeof s.imageDataUrl === 'string' && s.imageDataUrl.startsWith('data:image/')) {
          const match = s.imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
          if (match) {
            parts.push({ text: `Ảnh đính kèm của đoạn ${s.segId}:` });
            parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
          }
        }
      }

      if (Date.now() < geminiNormCooldownUntil) {
        res.json({ normalized: {}, cooldown: true });
        return;
      }

      let responseText = '[]';
      let lastNormErr: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: { parts },
            config: {
              systemInstruction:
                'Return strictly valid JSON array mapping every segId to its normalized Vietnamese TTS spokenText.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    segId: { type: Type.STRING },
                    spokenText: { type: Type.STRING },
                  },
                  required: ['segId', 'spokenText'],
                },
              },
            },
          });
          responseText = (response.text ?? '[]').trim();
          lastNormErr = null;
          break;
        } catch (err) {
          lastNormErr = err;
          const em = err instanceof Error ? err.message : String(err);
          if (em.includes('429') || em.includes('RESOURCE_EXHAUSTED')) {
            geminiNormCooldownUntil = Date.now() + 5 * 60_000;
            res.json({ normalized: {}, cooldown: true });
            return;
          }
          await new Promise((r) => setTimeout(r, 700));
        }
      }
      if (lastNormErr) throw lastNormErr;

      const parsed = JSON.parse(responseText);
      const map: Record<string, string> = {};
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.segId === 'string' && typeof item.spokenText === 'string') {
            map[item.segId] = item.spokenText;
          }
        }
      }
      res.json({ normalized: map });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi Gemini AI';
      res.status(500).json({ error: msg });
    }
  });

  // 4. Gemini TTS synthesis (`gemini-3.8-flash-lite-tts`)
  app.post('/api/tts/synthesize', async (req: Request, res: Response) => {
    const text = String(req.body?.text || '').trim();
    const prebuiltName = String(req.body?.prebuiltName || 'Kore');
    const stylePrompt = String(
      req.body?.stylePrompt ||
        'Speak naturally in clear, expressive standard Vietnamese.'
    );
    const speed = Math.max(0.65, Math.min(1.85, Number(req.body?.speed) || 1.15));

    if (!text) {
      res.status(400).json({ error: 'Nội dung đọc TTS không được để trống.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY chưa được cấu hình trong Settings > Secrets.',
      });
      return;
    }

    const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
    const voiceName = allowedVoices.has(prebuiltName) ? prebuiltName : 'Kore';

    try {
      const apiKey = process.env.GEMINI_API_KEY!;
      const attempts: Array<{ model: string; apiVersion: string; useMetadata: boolean }> = [
        { model: 'gemini-3.8-flash-lite-tts', apiVersion: 'v1alpha', useMetadata: true },
        { model: 'gemini-3.8-flash-tts', apiVersion: 'v1alpha', useMetadata: true },
      ];

      let base64Audio: string | undefined;
      let audioMimeType = '';
      const usedProvider = 'gemini_tts';
      const attemptErrors: string[] = [];

      if (Date.now() >= geminiTtsCooldownUntil) {
        for (const att of attempts) {
          try {
            const client = new GoogleGenAI({
              apiKey,
              apiVersion: att.apiVersion,
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
            });
            const partPayload = att.useMetadata
              ? { text, speechMetadata: { style: stylePrompt } }
              : { text: `${stylePrompt}: ${text}` };

            const response = await client.models.generateContent({
              model: att.model,
              contents: [{ role: 'user', parts: [partPayload] }],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
            });

            const inlinePart = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
            if (inlinePart?.data) {
              base64Audio = inlinePart.data;
              audioMimeType = String(inlinePart.mimeType || '').toLowerCase();
              break;
            }
            attemptErrors.push(`${att.model}(${att.apiVersion}): empty audio`);
          } catch (err) {
            const em = err instanceof Error ? err.message : String(err);
            attemptErrors.push(`${att.model}(${att.apiVersion}): ${em.slice(0, 160)}`);
            if (em.includes('429') || em.includes('RESOURCE_EXHAUSTED')) {
              geminiTtsCooldownUntil = Date.now() + 45_000;
            }
          }
        }
      }

      const tmpId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const normPath = path.join(OUTPUT_ROOT, `tts_norm_${tmpId}.mp3`);

      if (base64Audio) {
        const rawBuf = Buffer.from(base64Audio, 'base64');
        const isWav =
          audioMimeType.includes('wav') ||
          (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF');
        const isEncodedContainer =
          isWav ||
          audioMimeType.includes('mpeg') ||
          audioMimeType.includes('mp3') ||
          audioMimeType.includes('ogg') ||
          audioMimeType.includes('aac') ||
          audioMimeType.includes('mp4');
        const rawExt = isWav
          ? 'wav'
          : audioMimeType.includes('mp3') || audioMimeType.includes('mpeg')
          ? 'mp3'
          : audioMimeType.includes('ogg')
          ? 'ogg'
          : 'pcm';
        const rawPath = path.join(OUTPUT_ROOT, `tts_raw_${tmpId}.${rawExt}`);

        try {
          await fsp.writeFile(rawPath, rawBuf);
          const durationSec = await normalizeAudioWithSpeed(
            rawPath,
            normPath,
            speed,
            !isEncodedContainer
          );
          const normBuf = await fsp.readFile(normPath);
          res.json({
            audioBase64: normBuf.toString('base64'),
            mimeType: 'audio/mpeg',
            durationSec,
            provider: usedProvider,
          });
          return;
        } finally {
          fsp.unlink(rawPath).catch(() => {});
          fsp.unlink(normPath).catch(() => {});
        }
      }

      // Real Vietnamese speech fallback when Gemini TTS hits free-tier 429 quota
      const speakableText = text
        .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
        .replace(/[^\p{L}\p{N}\s.,!?;:()'"-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!/[\p{L}\p{N}]/u.test(speakableText)) {
        try {
          await runFfmpeg(
            [
              '-hide_banner',
              '-loglevel',
              'error',
              '-nostats',
              '-y',
              '-f',
              'lavfi',
              '-i',
              'anullsrc=r=44100:cl=stereo',
              '-t',
              '0.9',
              '-c:a',
              'libmp3lame',
              '-b:a',
              '128k',
              normPath,
            ],
            10000
          );
          const normBuf = await fsp.readFile(normPath);
          res.json({
            audioBase64: normBuf.toString('base64'),
            mimeType: 'audio/mpeg',
            durationSec: 0.9,
            provider: 'silence_fallback',
          });
          return;
        } finally {
          fsp.unlink(normPath).catch(() => {});
        }
      }

      const rawWords = speakableText.split(' ');
      const words: string[] = [];
      for (const w of rawWords) {
        if (w.length <= 150) {
          words.push(w);
        } else {
          for (let offset = 0; offset < w.length; offset += 150) {
            words.push(w.slice(offset, offset + 150));
          }
        }
      }
      const chunks: string[] = [];
      let cur = '';
      for (const w of words) {
        if ((cur + ' ' + w).trim().length > 165) {
          if (cur.trim()) chunks.push(cur.trim());
          cur = w;
        } else {
          cur = cur ? `${cur} ${w}` : w;
        }
      }
      if (cur.trim()) chunks.push(cur.trim());

      const mp3Parts: Buffer[] = [];
      for (const ch of chunks) {
        const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=${encodeURIComponent(
          ch
        )}`;
        let chunkBuf: Buffer | null = null;
        let lastStatus = 0;
        for (let tryIdx = 0; tryIdx < 3; tryIdx++) {
          const tr = await fetch(ttsUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(10000),
          });
          lastStatus = tr.status;
          if (tr.ok) {
            chunkBuf = Buffer.from(await tr.arrayBuffer());
            break;
          }
          await new Promise((r) => setTimeout(r, 350 * (tryIdx + 1)));
        }
        if (!chunkBuf || chunkBuf.length === 0) {
          throw new Error(attemptErrors.join(' | ') || `Fallback TTS HTTP ${lastStatus}`);
        }
        mp3Parts.push(chunkBuf);
      }

      const rawMp3Path = path.join(OUTPUT_ROOT, `tts_fb_${tmpId}.mp3`);
      try {
        await fsp.writeFile(rawMp3Path, Buffer.concat(mp3Parts));
        const durationSec = await normalizeAudioWithSpeed(rawMp3Path, normPath, speed, false);
        const normBuf = await fsp.readFile(normPath);
        res.json({
          audioBase64: normBuf.toString('base64'),
          mimeType: 'audio/mpeg',
          durationSec,
          provider: 'vi_fallback',
        });
      } finally {
        fsp.unlink(rawMp3Path).catch(() => {});
        fsp.unlink(normPath).catch(() => {});
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi Gemini TTS';
      console.error('[/api/tts/synthesize] Error:', msg);
      res.status(500).json({ error: msg });
    }
  });

  // 5. FFmpeg 1080x1920 9:16 Video Compositor (supports async polling to avoid proxy HTTP timeouts)
  interface RenderTaskRecord {
    status: 'running' | 'completed' | 'failed';
    mp4Url?: string;
    filename?: string;
    durationSec?: number;
    error?: string;
    startedAt: number;
  }
  const renderTasks = new Map<string, RenderTaskRecord>();

  const executeRenderPipeline = async (
    body: Record<string, unknown>
  ): Promise<{ mp4Url: string; filename: string; durationSec: number }> => {
    const jobIdRaw = String(body?.jobId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const slugRaw = String(body?.titleSlug || 'threads_video').replace(/[^a-zA-Z0-9_-]/g, '');
    const layout = (body?.layout || {}) as Record<string, unknown>;
    const media = (body?.media || {}) as Record<string, unknown>;
    const segments = Array.isArray(body?.segments) ? body.segments : [];

    if (!jobIdRaw || !segments.length) {
      throw new Error('Thiếu dữ liệu jobId hoặc danh sách đoạn để xuất MP4.');
    }

    const jobDir = path.resolve(OUTPUT_ROOT, jobIdRaw);
    if (!jobDir.startsWith(OUTPUT_ROOT + path.sep)) {
      throw new Error('Đường dẫn Job không hợp lệ.');
    }

    const cardsDir = path.join(jobDir, 'cards');
    const audioDir = path.join(jobDir, 'audio');
    await fsp.mkdir(cardsDir, { recursive: true });
    await fsp.mkdir(audioDir, { recursive: true });

    // Validate background video
    const bgPath = resolveAssetPath(String(media.bgVideoUrl || ''));
    if (!bgPath) {
      throw new Error('Video nền 9:16 không hợp lệ.');
    }

      // Prepare segment PNGs & audio files (supports WAV or MP3)
      const preparedSegs: Array<{
        cardPng: string;
        audioFile: string;
        startSec: number;
        endSec: number;
      }> = [];

      let maxEnd = 1.0;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const pngB64 = String(seg.cardPngBase64 || '').replace(/^data:image\/\w+;base64,/, '');
        const audioB64 = String(seg.audioBase64 || '').replace(/^data:audio\/\w+;base64,/, '');
        if (!pngB64 || !audioB64) continue;

        const audioBuf = Buffer.from(audioB64, 'base64');
        const isWav = audioBuf.length >= 12 && audioBuf.subarray(0, 4).toString('ascii') === 'RIFF';
        const cardPng = path.join(cardsDir, `card_${i}.png`);
        const audioFile = path.join(audioDir, `seg_${i}.${isWav ? 'wav' : 'mp3'}`);
        await fsp.writeFile(cardPng, Buffer.from(pngB64, 'base64'));
        await fsp.writeFile(audioFile, audioBuf);

        const startSec = Math.max(0, Number(seg.startSec) || 0);
        const endSec = Math.max(startSec + 0.5, Number(seg.endSec) || startSec + 2.0);
        if (endSec > maxEnd) maxEnd = endSec;
        preparedSegs.push({ cardPng, audioFile, startSec, endSec });
      }

      if (!preparedSegs.length) {
        throw new Error('Không có thẻ & âm thanh hợp lệ để ghép.');
      }

      const totalDur = Math.max(1.5, maxEnd);

      // Build Master Audio Mix (narration tracks aligned via adelay + looped BGM + transition SFX)
      const masterAudioWav = path.join(jobDir, 'master_mix.wav');
      const audioInputs: string[] = [];
      const audioFilters: string[] = [];
      const mixLabels: string[] = [];
      let aIdx = 0;

      for (let i = 0; i < preparedSegs.length; i++) {
        const s = preparedSegs[i];
        audioInputs.push('-i', s.audioFile);
        const delayMs = Math.max(0, Math.round(s.startSec * 1000));
        const lbl = `narr_${i}`;
        audioFilters.push(
          `[${aIdx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=${delayMs}|${delayMs}[${lbl}]`
        );
        mixLabels.push(`[${lbl}]`);
        aIdx++;
      }

      // Optional BGM
      if (media.bgmEnabled && Number(media.bgmVolumePct) > 0 && media.bgmUrl) {
        const bgmPath = resolveAssetPath(String(media.bgmUrl));
        if (bgmPath) {
          const vol = Math.max(0, Math.min(1, Number(media.bgmVolumePct) / 100));
          audioInputs.push('-stream_loop', '-1', '-i', bgmPath);
          audioFilters.push(
            `[${aIdx}:a]atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${vol.toFixed(3)}[bgm]`
          );
          mixLabels.push('[bgm]');
          aIdx++;
        }
      }

      // Optional transition SFX
      if (
        media.sfxEnabled &&
        Number(media.sfxVolumePct) > 0 &&
        Array.isArray(media.sfxUrls) &&
        media.sfxUrls.length > 0 &&
        preparedSegs.length > 1
      ) {
        const volSfx = Math.max(0, Math.min(1, Number(media.sfxVolumePct) / 100));
        const validSfxPaths = media.sfxUrls
          .map((u: string) => resolveAssetPath(String(u)))
          .filter(Boolean) as string[];
        if (validSfxPaths.length > 0) {
          for (let i = 1; i < preparedSegs.length; i++) {
            const sfxPath = validSfxPaths[(i - 1) % validSfxPaths.length];
            const delayMs = Math.max(0, Math.round(preparedSegs[i].startSec * 1000) - 60);
            audioInputs.push('-i', sfxPath);
            const lbl = `sfx_${i}`;
            audioFilters.push(
              `[${aIdx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${volSfx.toFixed(3)},adelay=${delayMs}|${delayMs}[${lbl}]`
            );
            mixLabels.push(`[${lbl}]`);
            aIdx++;
          }
        }
      }

      if (mixLabels.length === 1) {
        audioFilters.push(`${mixLabels[0]}apad=whole_dur=${totalDur.toFixed(3)}[aout]`);
      } else {
        audioFilters.push(
          `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur=${totalDur.toFixed(3)}[aout]`
        );
      }

      await runFfmpeg(
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-nostats',
          '-y',
          ...audioInputs,
          '-filter_complex',
          audioFilters.join(';'),
          '-map',
          '[aout]',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-c:a',
          'pcm_s16le',
          '-t',
          totalDur.toFixed(3),
          masterAudioWav,
        ],
        120000
      );

      // Optional sub-video reel (encode unique clips once, then loop seamlessly)
      let subReelPath: string | null = null;
      if (layout.subEnabled && Array.isArray(media.subVideoUrls) && media.subVideoUrls.length > 0) {
        const subPaths = Array.from(
          new Set(
            media.subVideoUrls
              .map((u: string) => resolveAssetPath(String(u)))
              .filter(Boolean) as string[]
          )
        ).slice(0, 12);

        if (subPaths.length > 0) {
          const subW = Math.max(64, Math.round((CANVAS_W * (Number(layout.subWPct) || 86)) / 100) & ~1);
          const subH = Math.max(64, Math.round((CANVAS_H * (Number(layout.subHPct) || 26)) / 100) & ~1);

          const subInputs: string[] = [];
          const subNorms: string[] = [];
          const subConcatIns: string[] = [];
          const fit = layout.subFit === 'contain' ? 'contain' : 'cover';

          subPaths.forEach((clip, ci) => {
            subInputs.push('-i', clip);
            const scaleExpr =
              fit === 'contain'
                ? `scale=${subW}:${subH}:force_original_aspect_ratio=decrease,pad=${subW}:${subH}:(ow-iw)/2:(oh-ih)/2:black`
                : `scale=${subW}:${subH}:force_original_aspect_ratio=increase,crop=${subW}:${subH}`;
            subNorms.push(`[${ci}:v]fps=24,${scaleExpr},setsar=1,format=yuv420p[sv${ci}]`);
            subConcatIns.push(`[sv${ci}]`);
          });

          subReelPath = path.join(jobDir, 'sub_reel.mp4');
          const subFilter =
            subPaths.length === 1
              ? subNorms[0].replace('[sv0]', '[vsub]')
              : `${subNorms.join(';')};${subConcatIns.join('')}concat=n=${subPaths.length}:v=1:a=0[vsub]`;

          await runFfmpeg(
            [
              '-hide_banner',
              '-loglevel',
              'error',
              '-nostats',
              '-y',
              ...subInputs,
              '-filter_complex',
              subFilter,
              '-map',
              '[vsub]',
              '-t',
              totalDur.toFixed(3),
              '-an',
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              '21',
              subReelPath,
            ],
            180000
          );
        }
      }

      // Final Single-Pass Video Composition (write atomically via .tmp.mp4)
      const finalFilename = `${slugRaw || 'threads_video'}.mp4`;
      const finalMp4 = path.join(jobDir, finalFilename);
      const tmpMp4 = path.join(jobDir, `${slugRaw || 'threads_video'}.tmp.mp4`);

      const vInputs: string[] = [
        '-stream_loop',
        '-1',
        '-t',
        totalDur.toFixed(3),
        '-i',
        bgPath,
        '-i',
        masterAudioWav,
      ];
      let nextIn = 2;
      let subInputIdx: number | null = null;
      if (subReelPath && fs.existsSync(subReelPath)) {
        vInputs.push('-stream_loop', '-1', '-t', totalDur.toFixed(3), '-i', subReelPath);
        subInputIdx = nextIn;
        nextIn++;
      }

      const cardInputs: Array<{ idx: number; startSec: number; endSec: number; segDur: number }> = [];
      for (const s of preparedSegs) {
        const segDur = Math.max(0.5, s.endSec - s.startSec);
        vInputs.push('-i', s.cardPng);
        cardInputs.push({ idx: nextIn, startSec: s.startSec, endSec: s.endSec, segDur });
        nextIn++;
      }

      const vChains: string[] = [
        `[0:v]fps=24,scale=${CANVAS_W}:${CANVAS_H}:force_original_aspect_ratio=increase,crop=${CANVAS_W}:${CANVAS_H},setsar=1,format=yuv420p[bg]`,
      ];
      let currV = 'bg';

      if (subInputIdx !== null) {
        const subCx = CANVAS_W * ((Number(layout.subXPct) || 50) / 100);
        const subCy = CANVAS_H * ((Number(layout.subYPct) || 64) / 100);
        vChains.push(
          `[${currV}][${subInputIdx}:v]overlay=x=${subCx.toFixed(1)}-w/2:y=${subCy.toFixed(1)}-h/2:shortest=1[v_with_sub]`
        );
        currV = 'v_with_sub';
      }

      const targetCardW = Math.max(
        240,
        Math.min(CANVAS_W - 24, Math.round(880 * ((Number(layout.cardScalePct) || 108) / 100)))
      );
      const cardCx = CANVAS_W * ((Number(layout.cardXPct) || 50) / 100);
      const cardCy = CANVAS_H * ((Number(layout.cardYPct) || 28) / 100);

      cardInputs.forEach((ci, step) => {
        const scaledLbl = `card_s_${step}`;
        const outLbl = `v_step_${step}`;
        vChains.push(
          `[${ci.idx}:v]scale=${targetCardW}:-1:flags=bilinear,format=yuva420p,loop=loop=-1:size=1:start=0,fps=24,trim=0:${ci.segDur.toFixed(3)},setpts=PTS-STARTPTS+${ci.startSec.toFixed(3)}/TB[${scaledLbl}]`
        );
        vChains.push(
          `[${currV}][${scaledLbl}]overlay=x=${cardCx.toFixed(1)}-w/2:y=${cardCy.toFixed(1)}-h/2:eof_action=pass:enable='between(t,${ci.startSec.toFixed(3)},${ci.endSec.toFixed(3)})'[${outLbl}]`
        );
        currV = outLbl;
      });

      vChains.push(`[${currV}]format=yuv420p[vfinal]`);

      await runFfmpeg(
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-nostats',
          '-y',
          ...vInputs,
          '-filter_complex',
          vChains.join(';'),
          '-map',
          '[vfinal]',
          '-map',
          '1:a',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-profile:v',
          'main',
          '-level',
          '4.0',
          '-preset',
          'ultrafast',
          '-crf',
          '25',
          '-maxrate',
          '1800k',
          '-bufsize',
          '3600k',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          '-t',
          totalDur.toFixed(3),
          tmpMp4,
        ],
        300000
      );

      await fsp.rename(tmpMp4, finalMp4);

      return {
        mp4Url: `/api/outputs/${encodeURIComponent(jobIdRaw)}/${encodeURIComponent(finalFilename)}`,
        filename: finalFilename,
        durationSec: totalDur,
      };
  };

  app.post('/api/render/mp4', async (req: Request, res: Response) => {
    const jobIdRaw = String(req.body?.jobId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const segments = Array.isArray(req.body?.segments) ? req.body.segments : [];
    if (!jobIdRaw || !segments.length) {
      res.status(400).json({ error: 'Thiếu dữ liệu jobId hoặc danh sách đoạn để xuất MP4.' });
      return;
    }

    if (req.body?.async) {
      const now = Date.now();
      for (const [k, rec] of renderTasks.entries()) {
        if (now - rec.startedAt > 3600_000) renderTasks.delete(k);
      }
      const renderId = `${jobIdRaw}_${now.toString(36)}`;
      renderTasks.set(renderId, { status: 'running', startedAt: now });
      void executeRenderPipeline(req.body)
        .then((result) => {
          renderTasks.set(renderId, {
            status: 'completed',
            mp4Url: result.mp4Url,
            filename: result.filename,
            durationSec: result.durationSec,
            startedAt: now,
          });
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Lỗi ghép video FFmpeg';
          console.error(`[/api/render/mp4 async] Job ${jobIdRaw} failed:`, msg);
          renderTasks.set(renderId, {
            status: 'failed',
            error: msg,
            startedAt: now,
          });
        });
      res.status(202).json({ renderId, status: 'running' });
      return;
    }

    try {
      const result = await executeRenderPipeline(req.body);
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi ghép video FFmpeg';
      console.error(`[/api/render/mp4] Job ${jobIdRaw} failed:`, msg);
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/render/status/:renderId', (req: Request, res: Response) => {
    const renderId = String(req.params.renderId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const rec = renderTasks.get(renderId);
    if (!rec) {
      res.status(404).json({ status: 'failed', error: 'Không tìm thấy tác vụ dựng video trên máy chủ.' });
      return;
    }
    res.json(rec);
  });

  // 6. Serve rendered MP4s safely with path confinement & explicit Range/MIME headers
  app.get('/api/outputs/:jobId/:filename', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = String(req.params.filename || '').replace(/[^a-zA-Z0-9._-]/g, '');
    if (!jobId || !filename) {
      res.status(400).send('Invalid path');
      return;
    }
    const target = path.resolve(OUTPUT_ROOT, jobId, filename);
    if (!target.startsWith(OUTPUT_ROOT + path.sep) || !fs.existsSync(target)) {
      res.status(404).send('Not found');
      return;
    }
    if (filename.toLowerCase().endsWith('.mp4')) {
      res.setHeader('Content-Type', 'video/mp4');
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(target, (err) => {
      if (err && !res.headersSent) {
        res.status(404).send('Not found');
      }
    });
  });

  // 7. Google Drive Script Notes API routes (Bearer token passed from Firebase Google Sign-In)
  app.get('/api/drive/notes', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Thiếu Google OAuth Bearer token.' });
      return;
    }
    try {
      const listUrl = new URL('https://www.googleapis.com/drive/v3/files');
      listUrl.searchParams.set('q', 'trashed = false');
      listUrl.searchParams.set('pageSize', '25');
      listUrl.searchParams.set('orderBy', 'modifiedTime desc');
      listUrl.searchParams.set('fields', 'files(id,name,modifiedTime,mimeType)');

      const upstream = await fetch(listUrl.toString(), {
        headers: { Authorization: authHeader },
      });
      const data = await upstream.json();
      if (!upstream.ok) {
        res.status(upstream.status).json(data);
        return;
      }

      const files: Array<{ id: string; name: string; modifiedTime?: string; mimeType?: string }> =
        Array.isArray(data?.files) ? data.files : [];

      const notes = await Promise.all(
        files.map(async (f) => {
          let content = '';
          try {
            const mediaRes = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`,
              { headers: { Authorization: authHeader } }
            );
            if (mediaRes.ok) {
              content = await mediaRes.text();
            }
          } catch {
            content = '';
          }
          return {
            id: f.id,
            title: f.name.replace(/\.txt$/i, ''),
            content,
            modifiedTime: f.modifiedTime,
          };
        })
      );

      res.json({ notes });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Drive fetch error';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/drive/notes', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Thiếu Google OAuth Bearer token.' });
      return;
    }
    try {
      const rawTitle = String(req.body?.title || 'Threads Studio Script').trim();
      const fileName = rawTitle.toLowerCase().endsWith('.txt') ? rawTitle : `${rawTitle}.txt`;
      const text = String(req.body?.text || '');

      const boundary = `threads_studio_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const metadata = JSON.stringify({
        name: fileName,
        mimeType: 'text/plain',
        appProperties: { source: 'threads-studio-pro' },
      });

      const multipartBody =
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${metadata}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: text/plain; charset=UTF-8\r\n\r\n` +
        `${text}\r\n` +
        `--${boundary}--`;

      const upstream = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime',
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: multipartBody,
        }
      );
      const data = await upstream.json();
      res.status(upstream.status).json(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Drive create error';
      res.status(502).json({ error: msg });
    }
  });

  app.delete('/api/drive/notes/:fileId', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Thiếu Google OAuth Bearer token.' });
      return;
    }
    const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!fileId) {
      res.status(400).json({ error: 'Mã ghi chú không hợp lệ.' });
      return;
    }
    try {
      const upstream = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: authHeader },
        }
      );
      if (upstream.status === 204 || upstream.ok) {
        res.json({ deleted: true });
      } else {
        const data = await upstream.json().catch(() => ({}));
        res.status(upstream.status).json(data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Drive delete error';
      res.status(502).json({ error: msg });
    }
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware vs static production serving
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    prune() {},
    dispose() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: hmrDisabled ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Threads Studio Pro running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
