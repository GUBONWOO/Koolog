import { NextRequest, NextResponse } from 'next/server';
import { getPosts, createPost } from '@/lib/posts';
import { isAuthed, requireAdmin } from '@/lib/auth';
import { isCategory, parsePostInput, readJson, SECRET_CATEGORY } from '@/lib/validate';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const rawCategory = searchParams.get('category') || '전체';
  const category = isCategory(rawCategory) ? rawCategory : '전체';
  const q = (searchParams.get('q') || '').slice(0, 100);

  if (category === SECRET_CATEGORY && !(await isAuthed())) {
    return NextResponse.json({ error: 'ログインが必要です。' }, { status: 401 });
  }

  const posts = await getPosts(category, q);
  return NextResponse.json(posts);
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const input = parsePostInput(await readJson(req));
  if (typeof input === 'string') {
    return NextResponse.json({ error: input }, { status: 400 });
  }

  const post = await createPost(input);
  return NextResponse.json(post, { status: 201 });
}
