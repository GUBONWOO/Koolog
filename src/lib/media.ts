// 파일 내용(magic bytes)으로 실제 형식을 판별한다.
// 클라이언트가 보낸 MIME 타입·파일명은 신뢰하지 않는다. SVG 는 스크립트를 담을 수 있어 허용하지 않음.

import path from 'path';

export type MediaKind = 'image' | 'video';
export type DetectedMedia = { kind: MediaKind; ext: string };

export const UPLOAD_DIR = path.join(process.cwd(), 'public', 'uploads');
export const UPLOAD_NAME_RE = /^[A-Za-z0-9_-]+\.[a-z0-9]+$/;

function ascii(buf: Buffer, start: number, end: number): string {
  return buf.subarray(start, end).toString('latin1');
}

export function detectMedia(buf: Buffer): DetectedMedia | null {
  if (buf.length < 12) return null;

  // 이미지
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'image', ext: 'jpg' };
  if (buf[0] === 0x89 && ascii(buf, 1, 4) === 'PNG') return { kind: 'image', ext: 'png' };
  if (ascii(buf, 0, 4) === 'GIF8') return { kind: 'image', ext: 'gif' };
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP') return { kind: 'image', ext: 'webp' };
  if (ascii(buf, 0, 2) === 'BM') return { kind: 'image', ext: 'bmp' };
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return { kind: 'image', ext: 'ico' };

  // ISO-BMFF (avif / mp4 / mov)
  if (ascii(buf, 4, 8) === 'ftyp') {
    const brand = ascii(buf, 8, 12);
    if (brand === 'avif' || brand === 'avis') return { kind: 'image', ext: 'avif' };
    if (brand === 'qt  ') return { kind: 'video', ext: 'mov' };
    if (/^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(brand)) return null; // 브라우저 미지원
    return { kind: 'video', ext: 'mp4' };
  }

  // Matroska / WebM
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    const head = ascii(buf, 0, Math.min(buf.length, 64));
    return { kind: 'video', ext: head.includes('webm') ? 'webm' : 'mkv' };
  }
  // AVI
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 11) === 'AVI') return { kind: 'video', ext: 'avi' };

  return null;
}

export function randomFilename(ext: string): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
}
