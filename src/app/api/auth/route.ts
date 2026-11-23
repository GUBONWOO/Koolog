import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  checkPin,
  createSessionToken,
  isAuthed,
  sessionCookieOptions,
} from '@/lib/auth';
import { isInternalRequest } from '@/lib/ip';
import { readJson } from '@/lib/validate';

function forbidden() {
  return NextResponse.json({ error: '内部ネットワークからのみアクセスできます。' }, { status: 403 });
}

// 로그인 상태 확인
export async function GET(req: NextRequest) {
  if (!isInternalRequest(req.headers)) return forbidden();
  return NextResponse.json({ authed: await isAuthed() });
}

// PIN 로그인 → 서명된 httpOnly 세션 쿠키 발급
export async function POST(req: NextRequest) {
  if (!isInternalRequest(req.headers)) return forbidden();

  const body = await readJson(req);
  const result = checkPin(body?.pin, req.headers);

  switch (result) {
    case 'ok': {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(SESSION_COOKIE, createSessionToken(), sessionCookieOptions(req));
      return res;
    }
    case 'locked':
      return NextResponse.json(
        { ok: false, error: '試行回数が多すぎます。しばらくしてから再度お試しください。' },
        { status: 429 }
      );
    case 'not-configured':
      console.error('[auth] SECRET_PIN が設定されていません。');
      return NextResponse.json({ ok: false, error: 'サーバーの設定エラーです。' }, { status: 503 });
    default:
      return NextResponse.json({ ok: false, error: 'パスワードが違います。' }, { status: 401 });
  }
}

// 로그아웃
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
