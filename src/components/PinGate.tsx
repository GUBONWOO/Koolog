"use client";

import { useEffect, useState } from 'react';

/** PIN 로그인. 성공하면 서버가 httpOnly 세션 쿠키를 발급한다. */
export async function loginWithPin(pin: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true };
    return { ok: false, error: data.error || 'パスワードが違います。' };
  } catch {
    return { ok: false, error: 'ネットワークエラーが発生しました。' };
  }
}

export async function fetchAuthStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth');
    if (!res.ok) return false;
    const data = await res.json();
    return data.authed === true;
  } catch {
    return false;
  }
}

/** 로그인되어 있을 때만 children 을 렌더링 */
export default function PinGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'checking' | 'locked' | 'authed'>('checking');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchAuthStatus().then((authed) => {
      if (!cancelled) setStatus(authed ? 'authed' : 'locked');
    });
    return () => { cancelled = true; };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const result = await loginWithPin(pin);
    setSubmitting(false);
    if (result.ok) {
      setStatus('authed');
    } else {
      setPinError(result.error ?? 'パスワードが違います。');
      setPin('');
    }
  };

  if (status === 'checking') {
    return <div className="flex justify-center py-24 text-stone-400">読み込み中...</div>;
  }
  if (status === 'authed') return <>{children}</>;

  return (
    <div className="max-w-sm mx-auto px-6 py-24 flex flex-col items-center gap-6">
      <div className="text-5xl">🔑</div>
      <h2 className="text-xl font-bold text-stone-800">パスワード確認</h2>
      <form onSubmit={handleSubmit} className="w-full flex flex-col gap-3">
        <input type="password" value={pin} onChange={(e) => { setPin(e.target.value); setPinError(''); }}
          placeholder="パスワードを入力してください" autoFocus
          className="w-full px-5 py-3 rounded-2xl border border-stone-200 text-stone-800 text-sm outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100 transition-all" />
        {pinError && <p className="text-sm text-rose-500">{pinError}</p>}
        <button type="submit" disabled={submitting || !pin}
          className="w-full py-3 rounded-full bg-rose-500 text-white font-semibold text-sm hover:bg-rose-600 disabled:opacity-50 transition-colors">
          確認
        </button>
      </form>
    </div>
  );
}
