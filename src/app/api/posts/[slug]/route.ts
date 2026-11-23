import { NextRequest, NextResponse } from 'next/server';
import { getPostBySlug, updatePost, deletePost } from '@/lib/posts';
import { isAuthed, requireAdmin } from '@/lib/auth';
import { parsePostInput, readJson, SECRET_CATEGORY } from '@/lib/validate';

type Params = { params: Promise<{ slug: string }> };

const notFound = () => NextResponse.json({ error: '記事が見つかりません。' }, { status: 404 });

export async function GET(_req: NextRequest, { params }: Params) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  // 비밀폴더 글은 로그인하지 않으면 존재 자체를 숨김
  if (!post || (post.category === SECRET_CATEGORY && !(await isAuthed()))) return notFound();
  return NextResponse.json(post);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const { slug } = await params;
  const input = parsePostInput(await readJson(req));
  if (typeof input === 'string') {
    return NextResponse.json({ error: input }, { status: 400 });
  }

  const post = await updatePost(slug, input);
  if (!post) return notFound();
  return NextResponse.json(post);
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const { slug } = await params;
  const ok = await deletePost(slug);
  if (!ok) return notFound();
  return NextResponse.json({ ok: true });
}
