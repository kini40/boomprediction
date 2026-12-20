import { CARD_SIZE, matchCard } from '@/lib/matchCard';

export const alt = 'Football match prediction on Premier Predictz';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return matchCard((await params).slug);
}
