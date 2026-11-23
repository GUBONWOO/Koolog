import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import { UPLOAD_DIR, UPLOAD_NAME_RE } from '@/lib/media';

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon',
  tiff: 'image/tiff', mp4: 'video/mp4', webm: 'video/webm',
  mov: 'video/quicktime', avi: 'video/x-msvideo', mkv: 'video/x-matroska',
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: parts } = await params;

  // 하위 디렉터리 없이 단일 파일명만 허용 (경로 이동 공격 방지)
  if (parts.length !== 1 || !UPLOAD_NAME_RE.test(parts[0])) {
    return new NextResponse(null, { status: 400 });
  }
  const filename = parts[0];

  try {
    const buffer = await readFile(path.join(UPLOAD_DIR, filename));
    const ext = filename.split('.').pop()!.toLowerCase();
    const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream';

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        // 브라우저의 MIME 추측 금지 + 파일을 직접 열어도 스크립트 실행 불가 (기존 SVG 대비)
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
        ...(contentType === 'application/octet-stream' ? { 'Content-Disposition': 'attachment' } : {}),
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
