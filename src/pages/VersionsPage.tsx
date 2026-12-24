import { useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useScene } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Button } from '../components/ui/Button';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { formatBytes, formatDateTime } from '../lib/format';

export default function VersionsPage() {
  const { versions, refreshVersions, applyDocument, saveVersion } = useScene();
  const { t } = usePrefs();
  const toast = useToast();
  const [restoring, setRestoring] = useState<number | null>(null);

  const restore = async (id: number) => {
    setRestoring(id);
    try {
      const res = await api.put<{ document: unknown }>('/scene-versions', { id });
      applyDocument(res.document as never);
      toast.success('Version restored', 'The scene now matches that snapshot.');
    } catch (err) {
      toast.error('Restore failed', err instanceof Error ? err.message : undefined);
    } finally {
      setRestoring(null);
    }
  };

  const remove = async (id: number) => {
    try {
      await api.del('/scene-versions', { id });
      await refreshVersions();
      toast.success('Version deleted');
    } catch (err) {
      toast.error('Delete failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <Card className="p-4">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold text-slate-50">{t('nav.versions')}</h1>
        <Badge tone="neutral">{versions.length}</Badge>
        <Button size="sm" className="ms-auto" onClick={() => void saveVersion()}>
          {t('scene.saveVersion')}
        </Button>
      </div>

      {versions.length === 0 ? (
        <EmptyState icon={<History className="h-6 w-6" aria-hidden />} title={t('common.empty')} description="Save a version to start the history." />
      ) : (
        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
          {versions.map((version) => (
            <li key={version.id} className="flex flex-wrap items-center gap-3 bg-slate-900/40 px-4 py-3">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 font-mono text-[11px] text-slate-400">
                v{version.version}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-xs font-medium text-slate-200">
                  {version.label}
                  {version.autosave && <Badge tone="sky">{t('scene.autosave')}</Badge>}
                </span>
                <span className="mt-0.5 block text-[11px] text-slate-500">
                  {version.created_by} · {formatDateTime(version.created_at)} · {formatBytes(version.size_bytes)}
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                loading={restoring === version.id}
                onClick={() => restore(version.id)}
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
              >
                {t('scene.restore')}
              </Button>
              <button
                type="button"
                onClick={() => remove(version.id)}
                className="rounded-md p-1.5 text-slate-500 transition hover:text-rose-300 focus-ring"
                aria-label={t('common.delete')}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
