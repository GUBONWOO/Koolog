// SSRF 방지용 이미지 다운로더.
// - http/https 만 허용
// - DNS 해석 결과가 사설/루프백/메타데이터 대역이면 차단 (연결 시점에 검사 → DNS rebinding 대응)
// - 리다이렉트마다 같은 검사, 최대 3회
// - 응답을 스트리밍으로 받으면서 크기 제한

import http from 'http';
import https from 'https';
import dns from 'dns';
import net from 'net';
import { isNonPublicIp } from './ip';

export class SafeFetchError extends Error {}

type Result = { status: number; contentType: string; body: Buffer };

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 15_000;

const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((a) => isNonPublicIp(a.address))) {
      return callback(new SafeFetchError('内部ネットワークのアドレスにはアクセスできません。'), '', 4);
    }
    if (options.all) {
      (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    } else {
      callback(null, list[0].address, list[0].family);
    }
  });
};

function requestOnce(url: URL, maxBytes: number): Promise<Result & { location?: string }> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return reject(new SafeFetchError('http / https のURLのみ対応しています。'));
    }
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // IP 리터럴은 lookup 을 거치지 않으므로 직접 검사
    if (net.isIP(host) && isNonPublicIp(host)) {
      return reject(new SafeFetchError('内部ネットワークのアドレスにはアクセスできません。'));
    }

    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.get(
      url,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          'Accept-Encoding': 'identity',
          Referer: url.origin + '/',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ status, contentType: '', body: Buffer.alloc(0), location: res.headers.location });
        }
        const declared = Number(res.headers['content-length'] || 0);
        if (declared > maxBytes) {
          res.destroy();
          return reject(new SafeFetchError('TOO_LARGE'));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            res.destroy();
            reject(new SafeFetchError('TOO_LARGE'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () =>
          resolve({
            status,
            contentType: String(res.headers['content-type'] || ''),
            body: Buffer.concat(chunks),
          })
        );
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new SafeFetchError('タイムアウトしました。')));
    req.on('error', reject);
  });
}

export async function safeFetch(input: string, maxBytes: number): Promise<Result> {
  let url = new URL(input);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const r = await requestOnce(url, maxBytes);
    if (!r.location) return r;
    url = new URL(r.location, url);
  }
  throw new SafeFetchError('リダイレクトが多すぎます。');
}
