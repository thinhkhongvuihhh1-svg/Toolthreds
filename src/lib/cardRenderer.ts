import { LayoutConfig, SegmentItem } from '../types/studio';

export function formatMetric(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.max(0, n));
}

function hashHue(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 360;
  }
  return Math.abs(h);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.trim().split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export async function renderThreadsCardPngBase64(
  seg: SegmentItem,
  layout: LayoutConfig,
  baseWidth = 920
): Promise<string> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const isDark = layout.cardTheme === 'dark';
  const bgCol = isDark ? '#18181B' : '#FFFFFF';
  const fgCol = isDark ? '#F4F4F5' : '#141414';
  const mutedCol = isDark ? '#A1A1AA' : '#262626';
  const borderCol = isDark ? '#2E2E34' : '#E5E7EB';

  const padX = 40;
  const padTop = 32;
  const padBottom = 30;
  const avatarSize = 58;
  const headerGap = 22;
  const contentW = baseWidth - padX * 2;
  const lineHeight = 44;

  ctx.font = '400 31px "DM Sans", system-ui, sans-serif';
  const lines = seg.rawText.trim() ? wrapLines(ctx, seg.rawText, contentW) : [];
  const textH = lines.length * lineHeight;

  let loadedImg: HTMLImageElement | null = null;
  let imgW = 0;
  let imgH = 0;
  if (seg.imageDataUrl) {
    loadedImg = await loadImage(seg.imageDataUrl).catch(() => null);
    if (loadedImg && loadedImg.width > 0) {
      const scale = Math.min(contentW / loadedImg.width, 500 / loadedImg.height);
      imgW = Math.max(1, Math.round(loadedImg.width * scale));
      imgH = Math.max(1, Math.round(loadedImg.height * scale));
    }
  }

  const footerH = 44;
  let totalH = padTop + avatarSize + headerGap + textH;
  if (loadedImg && imgH > 0) totalH += 18 + imgH;
  totalH += 22 + footerH + padBottom;

  canvas.width = baseWidth;
  canvas.height = totalH;

  // Card background
  drawRoundedRect(ctx, 0.5, 0.5, baseWidth - 1, totalH - 1, layout.cardRadiusPx);
  ctx.fillStyle = bgCol;
  ctx.fill();
  if (isDark || layout.cardRadiusPx > 0) {
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Avatar circle
  const avX = padX;
  const avY = padTop;
  const hue = hashHue(seg.username);
  const grad = ctx.createLinearGradient(avX, avY, avX + avatarSize, avY + avatarSize);
  grad.addColorStop(0, `hsl(${hue}, 65%, 52%)`);
  grad.addColorStop(1, `hsl(${(hue + 48) % 360}, 70%, 40%)`);

  let avatarImg: HTMLImageElement | null = null;
  if (seg.avatarUrl && seg.avatarUrl.startsWith('data:image/')) {
    avatarImg = await loadImage(seg.avatarUrl).catch(() => null);
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(avX + avatarSize / 2, avY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg && avatarImg.width > 0) {
    ctx.drawImage(avatarImg, avX, avY, avatarSize, avatarSize);
  } else {
    ctx.fillStyle = grad;
    ctx.fillRect(avX, avY, avatarSize, avatarSize);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 25px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((seg.username[0] || 'T').toUpperCase(), avX + avatarSize / 2, avY + avatarSize / 2 + 1);
  }
  ctx.restore();

  // Username or privacy pill
  const unameX = avX + avatarSize + 18;
  if (layout.hideUsername) {
    drawRoundedRect(
      ctx,
      unameX,
      avY + 17,
      Math.min(240, Math.max(120, seg.username.length * 14)),
      24,
      12
    );
    ctx.fillStyle = isDark ? '#3F3F46' : '#D4D4D8';
    ctx.fill();
  } else {
    ctx.fillStyle = fgCol;
    ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(seg.username, unameX, avY + avatarSize / 2);
  }

  // Top-right @ threads wordmark
  const rightX = baseWidth - padX;
  const brandCy = avY + avatarSize / 2;
  ctx.fillStyle = fgCol;
  ctx.font = 'italic 700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const word = 'threads';
  const wordW = ctx.measureText(word).width;
  ctx.fillText(word, rightX, brandCy);

  // Spiral @ icon
  const gx = rightX - wordW - 28;
  ctx.strokeStyle = fgCol;
  ctx.lineWidth = 2.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(gx, brandCy, 13, 0.3, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(gx, brandCy + 1, 6.2, 0, Math.PI * 2);
  ctx.stroke();

  // Body lines
  let cursorY = avY + avatarSize + headerGap;
  ctx.fillStyle = fgCol;
  ctx.font = '400 31px "DM Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (const line of lines) {
    ctx.fillText(line, padX, cursorY);
    cursorY += lineHeight;
  }

  // Optional attached image
  if (loadedImg && imgH > 0) {
    cursorY += 18;
    const imgX = padX + (contentW - imgW) / 2;
    ctx.save();
    drawRoundedRect(ctx, imgX, cursorY, imgW, imgH, 16);
    ctx.clip();
    ctx.drawImage(loadedImg, imgX, cursorY, imgW, imgH);
    ctx.restore();
    drawRoundedRect(ctx, imgX, cursorY, imgW, imgH, 16);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Footer action row (Heart, Comment, Repost, Share)
  const fy = totalH - padBottom - footerH / 2;
  let ax = padX;
  ctx.strokeStyle = mutedCol;
  ctx.fillStyle = mutedCol;
  ctx.lineWidth = 2.3;
  ctx.font = '400 23px "DM Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  // Heart
  ctx.beginPath();
  ctx.moveTo(ax + 14, fy + 10);
  ctx.bezierCurveTo(ax + 2, fy + 2, ax - 2, fy - 8, ax + 7, fy - 11);
  ctx.bezierCurveTo(ax + 11, fy - 12, ax + 14, fy - 8, ax + 14, fy - 6);
  ctx.bezierCurveTo(ax + 14, fy - 8, ax + 17, fy - 12, ax + 21, fy - 11);
  ctx.bezierCurveTo(ax + 30, fy - 8, ax + 26, fy + 2, ax + 14, fy + 10);
  ctx.stroke();
  ax += 36;
  if (seg.likes > 0) {
    const lbl = formatMetric(seg.likes);
    ctx.fillText(lbl, ax, fy);
    ax += ctx.measureText(lbl).width + 32;
  } else {
    ax += 26;
  }

  // Reply bubble
  ctx.beginPath();
  ctx.ellipse(ax + 13, fy - 1, 12, 11, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ax + 4, fy + 7);
  ctx.lineTo(ax + 1, fy + 12);
  ctx.stroke();
  ax += 36;
  if (seg.replies > 0) {
    const lbl = formatMetric(seg.replies);
    ctx.fillText(lbl, ax, fy);
    ax += ctx.measureText(lbl).width + 32;
  } else {
    ax += 26;
  }

  // Repost
  drawRoundedRect(ctx, ax + 2, fy - 9, 24, 18, 5);
  ctx.stroke();
  ax += 36;
  if (seg.reposts > 0) {
    const lbl = formatMetric(seg.reposts);
    ctx.fillText(lbl, ax, fy);
    ax += ctx.measureText(lbl).width + 32;
  } else {
    ax += 26;
  }

  // Share plane
  ctx.beginPath();
  ctx.moveTo(ax + 2, fy - 9);
  ctx.lineTo(ax + 25, fy - 9);
  ctx.lineTo(ax + 12, fy + 11);
  ctx.lineTo(ax + 9, fy + 1);
  ctx.closePath();
  ctx.stroke();

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.replace(/^data:image\/png;base64,/, '');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
