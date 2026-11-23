import { NextRequest, NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { requireAdmin } from '@/lib/auth';
import { detectMedia, randomFilename, UPLOAD_DIR } from '@/lib/media';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;  // 10MB
const MAX_VIDEO_SIZE = 200 * 1024 * 1024; // 200MB

export async function POST(req: NextRequest) {
  // proxy matcher 에서 제외된 경로이므로 여기서 내부망 + 로그인 확인
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_VIDEO_SIZE + 1024 * 1024) {
    return NextResponse.json({ error: 'ファイルサイズは200MB以下にしてください。' }, { status: 413 });
  }

  let file: File | null = null;
  try {
    const formData = await req.formData();
    const f = formData.get('file');
    file = f instanceof File ? f : null;
  } catch {
    return NextResponse.json({ error: 'リクエストの形式が正しくありません。' }, { status: 400 });
  }

  if (!file) {
    return NextResponse.json({ error: 'ファイルがありません。' }, { status: 400 });
  }
  if (file.size > MAX_VIDEO_SIZE) {
    return NextResponse.json({ error: 'ファイルサイズは200MB以下にしてください。' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // 파일 내용(magic bytes)으로 실제 형식 판별 — 클라이언트 MIME·파일명은 무시
  const media = detectMedia(buffer);
  if (!media) {
    return NextResponse.json(
      { error: '対応していないファイル形式です。（画像: JPG/PNG/GIF/WebP/AVIF/BMP、動画: MP4/MOV/WebM/MKV/AVI）' },
      { status: 400 }
    );
  }

  if (media.kind === 'image' && buffer.length > MAX_IMAGE_SIZE) {
    return NextResponse.json({ error: 'ファイルサイズは10MB以下にしてください。' }, { status: 400 });
  }

  const filename = randomFilename(media.ext);
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, filename), buffer);

  return NextResponse.json({ url: `/uploads/${filename}` });
}
