import { useEffect, useState } from 'react';
import { BookOpen, Download, FileArchive, Loader2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useScene } from '../../contexts/SceneContext';
import { usePrefs } from '../../contexts/PrefsContext';
import { useToast } from '../../contexts/ToastContext';
import { Button } from '../ui/Button';
import { Select } from '../ui/Input';
import { Badge, Card, EmptyState } from '../ui/Primitives';
import { buildSceneFromDoc, buildZip, ENGINE_PRESETS, exportFbxText, exportGlbBuffer } from '../../lib/sceneExporter';
import type { ExportRecord } from '../../lib/types';
import { formatBytes, formatDateTime } from '../../lib/format';

type Format = 'glb' | 'fbx' | 'zip';

export default function ExportPanel() {
  const { doc, projectId } = useScene();
  const { t } = usePrefs();
  const toast = useToast();
  const [format, setFormat] = useState<Format>('glb');
  const [presetId, setPresetId] = useState('unity');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<ExportRecord[]>([]);

  const preset = ENGINE_PRESETS.find((p) => p.id === presetId) ?? ENGINE_PRESETS[0];

  const loadHistory = async () => {
    try {
      const res = await api.get<{ exports: ExportRecord[] }>('/exports', { project_id: projectId });
      setHistory(res.exports || []);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [projectId]);

  const generate = async () => {
    setBusy(true);
    try {
      const scene = await buildSceneFromDoc(doc);
      let payload: ArrayBuffer | Blob;
      let mime = 'application/octet-stream';
      let ext = format;

      if (format === 'glb') {
        payload = await exportGlbBuffer(scene);
        mime = 'model/gltf-binary';
      } else if (format === 'fbx') {
        const text = exportFbxText(scene, doc.name || 'scene');
        payload = new Blob([text], { type: 'text/plain' });
        mime = 'application/octet-stream';
      } else {
        const glb = await exportGlbBuffer(scene);
        payload = await buildZip(glb, preset, doc.name || 'scene');
        mime = 'application/zip';
        ext = 'zip';
      }

      const base64 = await blobToBase64(payload instanceof Blob ? payload : new Blob([payload]));
      const res = await api.post<{ export: ExportRecord }>('/exports', {
        project_id: projectId,
        format: ext,
        engine: preset.id,
        name: `${doc.name || 'scene'}-${preset.id}`,
        mime_type: mime,
        data: base64,
      });
      await loadHistory();
      toast.success(t('export.ready'), `${res.export.name}.${ext} · ${formatBytes(res.export.size_bytes)}`);
    } catch (err) {
      toast.error('Export failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const download = async (record: ExportRecord) => {
    try {
      const res = await api.get<{ url: string }>('/exports', { action: 'download', id: record.id });
      window.open(res.url, '_blank', 'noopener');
    } catch (err) {
      toast.error('Could not create a signed link', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-4">
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs text-slate-400">
              <span>{t('export.format')}</span>
              <Select value={format} onChange={(e) => setFormat(e.target.value as Format)}>
                <option value="glb">.glb — binary glTF (recommended)</option>
                <option value="fbx">.fbx — ASCII FBX 7.4</option>
                <option value="zip">.zip — glb + guide + preset</option>
              </Select>
            </label>
            <label className="space-y-1.5 text-xs text-slate-400">
              <span>{t('export.preset')}</span>
              <Select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
                {ENGINE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </Select>
            </label>
          </div>

          <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/50 p-3">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200">
              <BookOpen className="h-3.5 w-3.5 text-indigo-400" aria-hidden />
              {t('export.guide')} — {preset.label}
            </p>
            <ol className="list-inside list-decimal space-y-1.5 text-[11px] leading-relaxed text-slate-400">
              {preset.guide.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-2 font-mono text-[10px] text-slate-500">
              {JSON.stringify(preset.config, null, 2)}
            </pre>
          </div>

          <Button
            className="mt-4 w-full"
            size="lg"
            loading={busy}
            onClick={generate}
            icon={busy ? undefined : <FileArchive className="h-4 w-4" aria-hidden />}
          >
            {busy ? t('export.generating') : t('export.generate')}
          </Button>
        </Card>

        <Card>
          <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-100">{t('export.history')}</h3>
            <Badge tone="neutral">{history.length}</Badge>
          </header>
          {history.length === 0 ? (
            <EmptyState icon={<Loader2 className="h-6 w-6" aria-hidden />} title={t('common.empty')} />
          ) : (
            <ul className="divide-y divide-white/5">
              {history.map((record) => (
                <li key={record.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                    {record.format}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-200">{record.name}</span>
                  <span className="hidden text-[11px] text-slate-500 sm:inline">{formatBytes(record.size_bytes)}</span>
                  <span className="hidden text-[11px] text-slate-500 md:inline">{formatDateTime(record.created_at)}</span>
                  <button
                    type="button"
                    onClick={() => download(record)}
                    className="rounded-md p-1.5 text-slate-500 transition hover:text-sky-300 focus-ring"
                    aria-label={t('common.download')}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="h-fit p-4">
        <h3 className="text-sm font-semibold text-slate-100">Scene summary</h3>
        <dl className="mt-3 space-y-2 text-xs text-slate-400">
          <div className="flex justify-between">
            <dt>{t('scene.nodes')}</dt>
            <dd className="font-mono text-slate-200">{doc.nodes.length}</dd>
          </div>
          <div className="flex justify-between">
            <dt>{t('scene.environment')}</dt>
            <dd className="font-mono text-slate-200">{doc.environment}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Format</dt>
            <dd className="font-mono text-slate-200">.{format}</dd>
          </div>
        </dl>
        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Exports are produced in the browser and stored in object storage. A signed download URL is generated on demand and expires after 15 minutes.
        </p>
      </Card>
    </div>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read export'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(blob);
  });
}
