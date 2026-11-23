import pool, { initDB } from './db';
import { Post, Category } from '@/types/post';
import { SECRET_CATEGORY } from './validate';

let initPromise: Promise<void> | null = null;
async function ensureDB() {
  if (!initPromise) {
    // 실패 시 다음 요청에서 재시도할 수 있도록 초기화
    initPromise = initDB().catch((e) => { initPromise = null; throw e; });
  }
  await initPromise;
}

function firstImageInContent(content: string): string | undefined {
  return content.match(/!\[[^\]]*\]\(([^)]+)\)/)?.[1];
}

function rowToPost(row: Record<string, unknown>): Post {
  const content = row.content as string;
  return {
    id: row.id as string,
    slug: row.slug as string,
    title: row.title as string,
    excerpt: row.excerpt as string,
    content,
    category: row.category as Category,
    emoji: row.emoji as string,
    coverImage: (row.cover_image as string) || firstImageInContent(content) || undefined,
    date: row.date as string,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

const EXCERPT_LEN = 120;

function makeExcerpt(content: string): string {
  const text = content
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/#{1,6}\s/g, '')
    .replace(/[*`\-]/g, '')
    .replace(/\n+/g, ' ')
    .trim();
  const chars = [...text];
  return chars.length > EXCERPT_LEN ? chars.slice(0, EXCERPT_LEN).join('') + '...' : text;
}

/**
 * 비밀폴더 글은 category === '비밀폴더' 로 명시적으로 요청했을 때만 반환한다.
 * ('전체' 목록·검색에는 섞이지 않음. 권한 확인은 호출하는 쪽에서 한다.)
 */
export async function getPosts(category?: string, q?: string): Promise<Post[]> {
  await ensureDB();

  const conditions: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (category && category !== '전체') {
    conditions.push(`category = $${idx++}`);
    values.push(category);
  } else {
    conditions.push(`category <> $${idx++}`);
    values.push(SECRET_CATEGORY);
  }
  if (q) {
    conditions.push(`(title ILIKE $${idx} OR content ILIKE $${idx} OR excerpt ILIKE $${idx})`);
    // LIKE 와일드카드(% _ \) 이스케이프
    values.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    idx++;
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await pool.query(
    `SELECT * FROM posts ${where} ORDER BY created_at DESC`,
    values
  );
  return result.rows.map(rowToPost);
}

export async function getPostBySlug(slug: string): Promise<Post | undefined> {
  await ensureDB();
  const result = await pool.query('SELECT * FROM posts WHERE slug = $1', [slug]);
  return result.rows[0] ? rowToPost(result.rows[0]) : undefined;
}

export async function createPost(data: {
  title: string;
  category: Category;
  content: string;
  emoji: string;
  coverImage?: string;
}): Promise<Post> {
  await ensureDB();

  const slug = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();
  const date = now.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const excerpt = makeExcerpt(data.content);

  const result = await pool.query(
    `INSERT INTO posts (slug, title, excerpt, content, category, emoji, cover_image, date)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [slug, data.title.trim(), excerpt, data.content, data.category, data.emoji || '📝', data.coverImage || null, date]
  );
  return rowToPost(result.rows[0]);
}

export async function updatePost(
  slug: string,
  data: { title: string; category: Category; content: string; emoji: string; coverImage?: string }
): Promise<Post | undefined> {
  await ensureDB();

  const excerpt = makeExcerpt(data.content);

  const result = await pool.query(
    `UPDATE posts
     SET title = $1, excerpt = $2, content = $3, category = $4, emoji = $5, cover_image = $6
     WHERE slug = $7
     RETURNING *`,
    [data.title.trim(), excerpt, data.content, data.category, data.emoji || '📝', data.coverImage || null, slug]
  );
  return result.rows[0] ? rowToPost(result.rows[0]) : undefined;
}

export async function deletePost(slug: string): Promise<boolean> {
  await ensureDB();
  const result = await pool.query('DELETE FROM posts WHERE slug = $1', [slug]);
  return (result.rowCount ?? 0) > 0;
}
