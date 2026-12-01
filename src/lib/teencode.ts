import { SegmentItem, VoiceAssignMode } from '../types/studio';

const VI_TEENCODE_MAP: Record<string, string> = {
  ko: 'không',
  k: 'không',
  kh: 'không',
  khum: 'không',
  hong: 'không',
  hông: 'không',
  hok: 'không',
  đc: 'được',
  dc: 'được',
  dk: 'được',
  đk: 'được',
  nc: 'nước',
  nnay: 'như này',
  ntn: 'như thế nào',
  trc: 'trước',
  bh: 'bây giờ',
  h: 'giờ',
  mn: 'mọi người',
  mng: 'mọi người',
  mik: 'mình',
  mk: 'mình',
  mh: 'mình',
  tui: 'tôi',
  t: 'tôi',
  m: 'mày',
  b: 'bạn',
  bn: 'bạn',
  vs: 'với',
  v: 'vậy',
  z: 'vậy',
  zậy: 'vậy',
  cx: 'cũng',
  cug: 'cũng',
  bt: 'bình thường',
  bth: 'bình thường',
  iu: 'yêu',
  thik: 'thích',
  r: 'rồi',
  rùi: 'rồi',
  lun: 'luôn',
  luon: 'luôn',
  ng: 'người',
  ngta: 'người ta',
  nta: 'người ta',
  sp: 'sản phẩm',
  ny: 'người yêu',
  nyc: 'người yêu cũ',
  gd: 'gia đình',
  gđ: 'gia đình',
  vn: 'Việt Nam',
  tq: 'Trung Quốc',
  ae: 'anh em',
  ce: 'chị em',
  ib: 'nhắn tin',
  cmt: 'bình luận',
  rep: 'trả lời',
  acc: 'tài khoản',
  ad: 'admin',
  đhs: 'chẳng hiểu sao',
  vcl: 'vãi chưởng',
  vl: 'vãi luôn',
  đm: 'đậu xanh',
  oke: 'ok',
  okela: 'ok luôn',
  j: 'gì',
  gi: 'gì',
  bik: 'biết',
  bit: 'biết',
  chx: 'chưa',
  ms: 'mới',
  lm: 'làm',
  ns: 'nói',
  nv: 'như vậy',
  kb: 'kết bạn',
};

const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
const EMOTICON_RE = /[:=;8][-^']?[)DdpP([\]{}|\\3]+|\)+|=\)+|:\(+|<3+/g;
const REPEAT_CHAR_RE = /([a-zA-Zà-ỹÀ-Ỹ])\1{2,}/g;
const MULTISPACE_RE = /\s+/g;

export function normalizeTeencodeOffline(text: string): string {
  if (!text) return '';
  let cleaned = text.replace(URL_RE, '');
  cleaned = cleaned.replace(EMOTICON_RE, ' ');
  cleaned = cleaned.replace(REPEAT_CHAR_RE, '$1');

  cleaned = cleaned.replace(/\b[a-zA-Z0-9à-ỹÀ-ỸđĐ]+\b/g, (word) => {
    const low = word.toLowerCase();
    if (low in VI_TEENCODE_MAP) {
      const repl = VI_TEENCODE_MAP[low];
      if (word[0] && word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase()) {
        return repl.charAt(0).toUpperCase() + repl.slice(1);
      }
      return repl;
    }
    return word;
  });

  cleaned = cleaned.replace(/[^\w\s,.!?;:'"“”\-()[\]à-ỹÀ-ỸđĐ]/g, ' ');
  cleaned = cleaned.replace(MULTISPACE_RE, ' ').trim();
  if (cleaned && !'.!?'.includes(cleaned[cleaned.length - 1])) {
    cleaned += '.';
  }
  return cleaned;
}

export function makeSlug(text: string): string {
  const words = (text.toLowerCase().match(/[a-z0-9à-ỹđ]+/gi) || []).slice(0, 4);
  if (!words.length) return 'threads_video';
  const raw = words.join('_');
  const map: Record<string, string> = {
    à:'a',á:'a',ạ:'a',ả:'a',ã:'a',â:'a',ầ:'a',ấ:'a',ậ:'a',ẩ:'a',ẫ:'a',ă:'a',ằ:'a',ắ:'a',ặ:'a',ẳ:'a',ẵ:'a',
    è:'e',é:'e',ẹ:'e',ẻ:'e',ẽ:'e',ê:'e',ề:'e',ế:'e',ệ:'e',ể:'e',ễ:'e',
    ì:'i',í:'i',ị:'i',ỉ:'i',ĩ:'i',
    ò:'o',ó:'o',ọ:'o',ỏ:'o',õ:'o',ô:'o',ồ:'o',ố:'o',ộ:'o',ổ:'o',ỗ:'o',ơ:'o',ờ:'o',ớ:'o',ợ:'o',ở:'o',ỡ:'o',
    ù:'u',ú:'u',ụ:'u',ủ:'u',ũ:'u',ư:'u',ừ:'u',ứ:'u',ự:'u',ử:'u',ữ:'u',
    ỳ:'y',ý:'y',ỵ:'y',ỷ:'y',ỹ:'y',
    đ:'d',
  };
  const ascii = raw
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9_]/g, '');
  return ascii.slice(0, 32) || 'threads_video';
}

export function parseManualScript(rawScript: string, maxComments: number): { slug: string; segments: SegmentItem[] } {
  const blocks = rawScript
    .trim()
    .split(/\n\s*---+\s*\n|\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (!blocks.length) {
    throw new Error('Nội dung kịch bản trống.');
  }

  const limit = Math.max(1, maxComments + 1);
  const sliced = blocks.slice(0, limit);

  const segments: SegmentItem[] = sliced.map((blk, idx) => {
    let username = idx === 0 ? 'tac_gia_threads' : `nguoi_dung_${String(idx).padStart(2, '0')}`;
    let likes = Math.max(50, Math.floor(2400 / (idx + 1)));
    let text = blk;

    const m1 = blk.match(/^@?([a-zA-Z0-9._]{2,30})\s*\|\s*(\d+)\s*:\s*(.+)$/s);
    if (m1) {
      username = m1[1];
      likes = parseInt(m1[2], 10);
      text = m1[3].trim();
    } else {
      const m2 = blk.match(/^@([a-zA-Z0-9._]{2,30})\s*:\s*(.+)$/s);
      if (m2) {
        username = m2[1];
        text = m2[2].trim();
      }
    }

    return {
      segId: idx === 0 ? 'root' : `cmt_${String(idx).padStart(2, '0')}`,
      isRootPost: idx === 0,
      username,
      rawText: text,
      spokenText: normalizeTeencodeOffline(text) || text,
      likes,
      replies: Math.max(2, Math.floor(likes / 35)),
      reposts: Math.max(1, Math.floor(likes / 18)),
      enabled: true,
      voiceId: '',
      durationSec: 0,
      startSec: 0,
      endSec: 0,
    };
  });

  return {
    slug: makeSlug(segments[0].rawText),
    segments,
  };
}

export function assignVoicesToSegments(
  segments: SegmentItem[],
  pool: string[],
  mode: VoiceAssignMode
): SegmentItem[] {
  const usable = pool.length ? pool : ['vi_kore_sweet', 'vi_puck_witty'];
  let prev = '';
  return segments.map((seg, idx) => {
    if (seg.voiceId && usable.includes(seg.voiceId)) {
      return seg;
    }
    let picked = usable[0];
    if (mode === 'single' || usable.length === 1) {
      picked = usable[0];
    } else if (mode === 'round_robin') {
      picked = usable[idx % usable.length];
    } else {
      const choices = usable.filter((v) => v !== prev);
      const list = choices.length ? choices : usable;
      picked = list[Math.floor(Math.random() * list.length)];
      prev = picked;
    }
    return { ...seg, voiceId: picked };
  });
}
