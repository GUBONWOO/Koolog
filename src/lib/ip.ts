// IP 주소 판별 유틸 (proxy / route handler / 서버 컴포넌트 공용, Node 전용 API 미사용)

function parseIPv4(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return nums.every((n) => n >= 0 && n <= 255) ? nums : null;
}

/** IPv4-mapped IPv6(::ffff:1.2.3.4) 를 IPv4 로 정규화 */
export function normalizeIp(raw: string): string {
  let ip = raw.trim().toLowerCase();
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
  if (ip.startsWith('::ffff:') && ip.includes('.')) ip = ip.slice(7);
  // "1.2.3.4:5678" 형태(포트 포함) 제거
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.split(':')[0];
  return ip;
}

/** 사설망 / 루프백 (= 내부 네트워크) */
export function isInternalIp(raw: string): boolean {
  const ip = normalizeIp(raw);
  const v4 = parseIPv4(ip);
  if (v4) {
    const [a, b] = v4;
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (!ip.includes(':')) return false;
  return ip === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(ip) || /^fe[89ab][0-9a-f]?:/.test(ip);
}

/** 외부로 요청을 보내면 안 되는 주소 (SSRF 방지용, 내부망보다 넓은 범위) */
export function isNonPublicIp(raw: string): boolean {
  const ip = normalizeIp(raw);
  const v4 = parseIPv4(ip);
  if (v4) {
    const [a, b, c] = v4;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) ||           // link-local / 클라우드 메타데이터
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224                              // 멀티캐스트 / 예약
    );
  }
  if (!ip.includes(':')) return true; // 해석 불가 → 차단
  return (
    ip === '::' ||
    ip === '::1' ||
    ip.startsWith('64:ff9b:') ||            // NAT64
    ip.startsWith('::ffff:') ||             // 16진 표기 IPv4-mapped
    /^f[cd][0-9a-f]{0,2}:/.test(ip) ||      // ULA fc00::/7
    /^fe[89ab][0-9a-f]?:/.test(ip) ||       // link-local fe80::/10
    ip.startsWith('ff')                     // 멀티캐스트
  );
}

/**
 * 클라이언트 IP 추정.
 * X-Forwarded-For 의 "맨 오른쪽" 값 = 가장 가까운 프록시가 직접 붙인 주소이므로
 * 클라이언트가 임의로 앞쪽에 넣은 값에 속지 않는다.
 */
export function getClientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const list = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (list.length) return normalizeIp(list[list.length - 1]);
  }
  return normalizeIp(headers.get('x-real-ip') ?? '');
}

export function isInternalRequest(headers: Headers): boolean {
  return isInternalIp(getClientIp(headers));
}
