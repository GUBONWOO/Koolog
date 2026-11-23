import { NextRequest } from 'next/server';
import { Category } from '@/types/post';

export const POST_CATEGORIES: readonly Category[] = ['요리', '공부', '잡동사니', '비밀폴더'];
export const SECRET_CATEGORY: Category = '비밀폴더';

export function isCategory(v: unknown): v is Category {
  return typeof v === 'string' && (POST_CATEGORIES as readonly string[]).includes(v);
}

/** JSON 파싱 실패 시 null (500 대신 400 으로 처리하기 위해) */
export async function readJson(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

export type PostInput = {
  title: string;
  category: Category;
  content: string;
  emoji: string;
  coverImage?: string;
};

const MAX_TITLE = 200;
const MAX_CONTENT = 200_000;
const MAX_EMOJI_CHARS = 10;

function isSafeImageUrl(url: string): boolean {
  if (/^\/uploads\/[A-Za-z0-9._-]+$/.test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parsePostInput(body: Record<string, unknown> | null): PostInput | string {
  if (!body) return 'リクエストの形式が正しくありません。';
  const { title, category, content, emoji, coverImage } = body;

  if (typeof title !== 'string' || !title.trim() || typeof content !== 'string' || !content.trim()) {
    return '必須項目を入力してください。';
  }
  if (!isCategory(category)) return 'カテゴリが正しくありません。';
  if (title.trim().length > MAX_TITLE) return `タイトルは${MAX_TITLE}文字以内にしてください。`;
  if (content.length > MAX_CONTENT) return '内容が長すぎます。';

  const emojiStr = typeof emoji === 'string' && emoji ? emoji : '📝';
  if ([...emojiStr].length > MAX_EMOJI_CHARS) return '絵文字が正しくありません。';

  let cover: string | undefined;
  if (coverImage !== undefined && coverImage !== null && coverImage !== '') {
    if (typeof coverImage !== 'string' || coverImage.length > 2000 || !isSafeImageUrl(coverImage)) {
      return 'カバー画像のURLが正しくありません。';
    }
    cover = coverImage;
  }

  return { title: title.trim(), category, content, emoji: emojiStr, coverImage: cover };
}
