import { NextRequest, NextResponse } from 'next/server';
import { isInternalRequest } from '@/lib/ip';

/**
 * 1차 방어선: 외부 네트워크에서 쓰기 페이지·관리 API 접근 차단.
 * 실제 권한 확인(세션 쿠키)은 각 route handler 의 requireAdmin() 에서 다시 한다.
 *
 * /api/upload 는 matcher 에서 제외한다. proxy 를 거치면 요청 본문이 최대 10MB 까지만
 * 버퍼링되어 대용량 동영상 업로드가 잘리기 때문. (route handler 에서 직접 검사)
 */
export function proxy(req: NextRequest) {
  if (isInternalRequest(req.headers)) return NextResponse.next();

  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/api/')) {
    // 공개 API: 글 조회(GET)
    if (pathname.startsWith('/api/posts') && (req.method === 'GET' || req.method === 'HEAD')) {
      return NextResponse.next();
    }
    return NextResponse.json({ error: '内部ネットワークからのみアクセスできます。' }, { status: 403 });
  }

  // 쓰기 페이지 → 홈으로
  return NextResponse.redirect(new URL('/', req.url));
}

export const config = {
  matcher: [
    '/write',
    '/blog/:slug/edit',
    '/api/posts',
    '/api/posts/:path*',
    '/api/upload/from-url',
    '/api/auth',
  ],
};
