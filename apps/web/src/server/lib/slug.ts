import { queryOne } from '../db';

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'post'
  );
}

export async function uniquePostSlug(title: string, excludeId?: string): Promise<string> {
  const base = slugify(title);
  let slug = base;
  for (let i = 2; i < 200; i++) {
    const hit = await queryOne<{ id: string }>('SELECT id FROM posts WHERE slug = ?', [slug]);
    if (!hit || hit.id === excludeId) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}
