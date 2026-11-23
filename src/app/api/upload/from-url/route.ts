import { NextRequest, NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { requireAdmin } from '@/lib/auth';
import { detectMedia, randomFilename, UPLOAD_DIR } from '@/lib/media';
import { safeFetch, SafeFetchError } from '@/lib/safeFetch';
import { readJson } from '@/lib/validate';

const MAX_SIZE = 10 * 1024 * 1024; // 10MB

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const body = await readJson(req);
  const url = body?.url;
  if (!url || typeof url !== 'string') {
    return NextResponse.json({ error: 'URLが正しくありません。' }, { status: 400 });
  }

  try {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
  } catch {
    return NextResponse.json({ error: '有効なURLを入力してください。' }, { status: 400 });
  }

  let res;
  try {
    res = await safeFetch(url, MAX_SIZE);
  } catch (e) {
    if (e instanceof SafeFetchError) {
      const msg = e.message === 'TOO_LARGE' ? 'ファイルサイズは10MB以下にしてください。' : e.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error('[from-url] fetch error:', e);
    return NextResponse.json({ error: '画像を取得できません。URLを確認してください。' }, { status: 400 });
  }

  if (res.status < 200 || res.status >= 300) {
    return NextResponse.json(
      { error: `取得失敗 (HTTP ${res.status})。このサイトは外部アクセスを制限している可能性があります。` },
      { status: 400 }
    );
  }
  if (res.body.length === 0) {
    return NextResponse.json({ error: '空のレスポンスが返されました。' }, { status: 400 });
  }

  // 실제 파일 내용으로만 판별 (URL 확장자·Content-Type 은 신뢰하지 않음)
  const media = detectMedia(res.body);
  if (!media || media.kind !== 'image') {
    const ct = res.contentType.split(';')[0].trim() || '不明';
    return NextResponse.json(
      { error: `対応している画像ファイルではありません (${ct})。JPG / PNG / GIF / WebP / AVIF のURLか確認してください。` },
      { status: 400 }
    );
  }

  const filename = randomFilename(media.ext);
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, filename), res.body);

  return NextResponse.json({ url: `/uploads/${filename}` });
}
