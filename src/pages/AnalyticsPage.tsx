import { useEffect, useState } from 'react';
import { BarChart3, Download, Eye, HardDrive, ShoppingBag, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { useScene } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { Card, EmptyState, Skeleton } from '../components/ui/Primitives';
import { formatBytes, formatNumber } from '../lib/format';

interface Analytics {
  counts: Record<string, number>;
  timeline: { day: string; count: number }[];
  top_assets: { asset_id: number; name: string; count: number }[];
  storage_bytes: number;
  export_count: number;
}

export default function AnalyticsPage() {
  const { projectId } = useScene();
  const { t } = usePrefs();
  const [data, setData] = useState<Analytics | null>(null);

  useEffect(() => {
    api.get<Analytics>('/platform?resource=analytics', { project_id: projectId })
      .then(setData)
      .catch(() => setData(null));
  }, [projectId]);

  const max = Math.max(1, ...(data?.timeline ?? []).map((d) => d.count));

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h1 className="mb-4 text-lg font-semibold text-slate-50">{t('nav.analytics')}</h1>
        {!data ? (
          <div className="grid gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat icon={<Eye className="h-4 w-4" aria-hidden />} label="Views" value={formatNumber(data.counts.views || 0)} />
              <Stat icon={<Download className="h-4 w-4" aria-hidden />} label="Downloads" value={formatNumber(data.counts.downloads || 0)} />
              <Stat icon={<Upload className="h-4 w-4" aria-hidden />} label="Uploads" value={formatNumber(data.counts.uploads || 0)} />
              <Stat icon={<ShoppingBag className="h-4 w-4" aria-hidden />} label="Sales" value={formatNumber(data.counts.sales || 0)} />
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <BarChart3 className="h-4 w-4 text-indigo-400" aria-hidden /> Activity
                </p>
                {data.timeline.length === 0 ? (
                  <EmptyState title={t('common.empty')} />
                ) : (
                  <div className="flex h-40 items-end gap-1">
                    {data.timeline.slice(-30).map((point) => (
                      <div key={point.day} className="group relative flex-1" title={`${point.day}: ${point.count}`}>
                        <div
                          className="w-full rounded-t bg-gradient-to-t from-indigo-600/60 to-indigo-400 transition-all"
                          style={{ height: `${Math.max(4, (point.count / max) * 130)}px` }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
                <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <HardDrive className="h-4 w-4 text-indigo-400" aria-hidden /> {t('dash.storage')}
                </p>
                <p className="text-2xl font-semibold text-slate-50">{formatBytes(data.storage_bytes)}</p>
                <p className="mt-1 text-[11px] text-slate-500">{data.export_count} exports · {data.counts.comments || 0} comments</p>

                <p className="mt-4 mb-2 text-xs font-semibold text-slate-300">Top assets</p>
                <ul className="space-y-1.5">
                  {data.top_assets.map((asset) => (
                    <li key={asset.asset_id} className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">{asset.name}</span>
                      <span className="font-mono text-slate-300">{asset.count}</span>
                    </li>
                  ))}
                  {data.top_assets.length === 0 && <li className="text-[11px] text-slate-600">No activity yet</li>}
                </ul>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4">
      <p className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-slate-500">{icon} {label}</p>
      <p className="mt-1.5 text-xl font-semibold text-slate-50">{value}</p>
    </div>
  );
}
