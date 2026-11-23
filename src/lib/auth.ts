import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { getClientIp, isInternalRequest } from './ip';

export const SESSION_COOKIE = 'koolog_session';
const SESSION_TTL_SEC = 60 * 60 * 12; // 12시간

// AUTH_SECRET 이 없으면 프로세스마다 랜덤 키 (재시작 시 로그아웃됨)
const SIGNING_KEY = process.env.AUTH_SECRET || randomBytes(32).toString('hex');

function sign(payload: string): string {
  return createHmac('sha256', SIGNING_KEY).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function createSessionToken(): string {
  const exp = String(Math.floor(Date.now() / 1000) + SESSION_TTL_SEC);
  return `${exp}.${sign(exp)}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < Date.now()) return false;
  return safeEqual(sig, sign(exp));
}

export function sessionCookieOptions(req: NextRequest) {
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '');
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: proto === 'https',
    path: '/',
    maxAge: SESSION_TTL_SEC,
  };
}

/** 서버 컴포넌트 / route handler 에서 로그인 여부 확인 */
export async function isAuthed(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

// ---- PIN 확인 + 무차별 대입 방지 ----

const MAX_FAILS_PER_IP = 5;
const MAX_FAILS_GLOBAL = 20;
const LOCK_MS = 15 * 60 * 1000;

type FailState = { count: number; first: number };
const failsByIp = new Map<string, FailState>();
let globalFails: FailState = { count: 0, first: 0 };

function isLocked(state: FailState | undefined, max: number): boolean {
  if (!state) return false;
  if (Date.now() - state.first > LOCK_MS) return false;
  return state.count >= max;
}

function bump(state: FailState | undefined): FailState {
  if (!state || Date.now() - state.first > LOCK_MS) return { count: 1, first: Date.now() };
  return { count: state.count + 1, first: state.first };
}

export type PinResult = 'ok' | 'wrong' | 'locked' | 'not-configured';

export function checkPin(pin: unknown, headers: Headers): PinResult {
  const correct = process.env.SECRET_PIN;
  if (!correct) return 'not-configured';

  const ip = getClientIp(headers) || 'unknown';
  if (isLocked(failsByIp.get(ip), MAX_FAILS_PER_IP) || isLocked(globalFails, MAX_FAILS_GLOBAL)) {
    return 'locked';
  }

  if (typeof pin === 'string' && safeEqual(pin, correct)) {
    failsByIp.delete(ip);
    return 'ok';
  }

  failsByIp.set(ip, bump(failsByIp.get(ip)));
  globalFails = bump(globalFails);
  // 오래된 항목 정리
  if (failsByIp.size > 1000) {
    for (const [k, v] of failsByIp) if (Date.now() - v.first > LOCK_MS) failsByIp.delete(k);
  }
  return 'wrong';
}

/**
 * 쓰기 API 공통 가드: 내부 네트워크 + 로그인 세션 둘 다 필요.
 * 문제가 있으면 에러 응답, 통과하면 null.
 */
export async function requireAdmin(req: NextRequest): Promise<NextResponse | null> {
  if (!isInternalRequest(req.headers)) {
    return NextResponse.json({ error: '内部ネットワークからのみアクセスできます。' }, { status: 403 });
  }
  // CSRF 방지: 다른 사이트에서 보낸 요청 거부
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (origin && host) {
    let originHost = '';
    try { originHost = new URL(origin).host; } catch { /* invalid */ }
    if (originHost !== host) {
      return NextResponse.json({ error: '不正なリクエストです。' }, { status: 403 });
    }
  }
  if (!verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.json({ error: 'ログインが必要です。' }, { status: 401 });
  }
  return null;
}
