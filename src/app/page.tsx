import { Suspense } from 'react';
import { connection } from 'next/server';
import HomeContent from '@/components/HomeContent';

// 정적 프리렌더(URL이 '/')로 두면 '/?category=…' 로 직접 들어온 뒤 '/'(すべて) 링크가
// 같은 URL로 취급되어 이동하지 않는다. 요청마다 렌더해 실제 URL을 기준으로 삼게 한다.
export default async function HomePage() {
  await connection();
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-32">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="bg-white rounded-3xl h-72 animate-pulse border border-stone-100" />
            ))}
          </div>
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
