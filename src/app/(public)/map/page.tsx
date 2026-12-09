import type { Metadata } from 'next';
import { getSession } from '@/lib/auth';
import { listMapPoints } from '@/lib/db/backend';
import MapExplorer from '@/components/map/MapExplorer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '问题地图',
  description: '在地图上查看试点片区的公共设施问题点位、状态与优先级，并按类别、时间和优先级筛选。',
};

export default async function MapPage() {
  const [session, data] = await Promise.all([getSession(), listMapPoints({ limit: 400 })]);

  return (
    <MapExplorer
      initialPoints={data.points}
      initialTotal={data.total}
      hiddenUnreviewed={data.hiddenUnreviewed}
      isAdmin={Boolean(session)}
    />
  );
}

