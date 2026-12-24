import { useEffect, useRef, useState } from 'react';
import { Copy, FileJson, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Checkbox, Input } from '../ui/Input';
import { Badge, Progress } from '../ui/Primitives';
import { usePrefs } from '../../contexts/PrefsContext';
import { useToast } from '../../contexts/ToastContext';
import type { Asset } from '../../lib/types';
import {
  DEFAULT_UPLOAD_SETTINGS, Uploader, extensionOf, isHeic, MAX_FILE_BYTES,
  type UploadSettings, type UploadTask,
} from '../../lib/uploader';

interface Props {
  projectId: number;
  folderId?: number | null;
  onUploaded: (asset: Asset) => void;
  onClose?: () => void;
}

const KIND_LABEL: Record<string, string> = {
  model: '3D model',
  texture: 'Texture',
  audio: 'Audio',
  scene: 'Scene JSON',
  archive: 'Archive',
  other: 'File',
};

/**
 * Upload console: drag & drop, browse, clipboard paste, mobile capture inputs,
 * per-file progress, thumbnails, cancel/retry and browser-side optimisation.
 */
export default function UploadPanel({ projectId, folderId, onUploaded }: Props) {
  const { t } = usePrefs();
  const toast = useToast();
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [settings, setSettings] = useState<UploadSettings>(DEFAULT_UPLOAD_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);
  // The uploader lives as long as the panel. Its callbacks read the latest props
  // through handlersRef, and the context (project, folder, settings) is pushed in
  // below, so nothing is captured stale from the first render.
  const handlersRef = useRef<{
    onComplete: (asset: Asset, task: UploadTask) => void;
    onError: (task: UploadTask, message: string) => void;
  }>({ onComplete: () => {}, onError: () => {} });

  const [uploader, setUploader] = useState<Uploader | null>(null);

  // Created once, after mount (never during render). Context is pushed in below.
  useEffect(() => {
    setUploader(
      new Uploader({
        projectId: 0,
        folderId: null,
        settings: DEFAULT_UPLOAD_SETTINGS,
        onChange: setTasks,
        onComplete: (asset, task) => handlersRef.current.onComplete(asset, task),
        onError: (task, message) => handlersRef.current.onError(task, message),
      }),
    );
  }, []);

  // Latest props/translations for the upload callbacks.
  useEffect(() => {
    handlersRef.current = {
      onComplete: (asset, task) => {
        onUploaded(asset);
        toast.success(
          `${task.name} ${t('upload.addedToLibrary')}`,
          `${KIND_LABEL[asset.kind] ?? asset.kind} · ${(asset.size_bytes / 1024).toFixed(0)} KB`,
        );
      },
      onError: (task, message) => {
        const friendly = message === 'HEIC_UNSUPPORTED' ? t('upload.heicUnsupported') : message;
        toast.error(`${task.name}: ${friendly}`);
      },
    };
  }, [onUploaded, t, toast]);

  useEffect(() => {
    uploader?.updateContext({ projectId, folderId, settings });
  }, [uploader, projectId, folderId, settings]);

  const addFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    const rejected = list.filter((f) => {
      const ext = extensionOf(f.name);
      return !ext || f.size > MAX_FILE_BYTES;
    });
    if (rejected.length) {
      toast.error(
        t('upload.badType'),
        rejected.map((f) => f.name).join(', '),
      );
    }
    const usable = list.filter((f) => !rejected.includes(f));
    if (usable.length) uploader?.enqueue(usable);
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files);
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  };

  const pending = tasks.filter((x) => x.status === 'queued' || x.status === 'preparing' || x.status === 'uploading' || x.status === 'processing').length;
  const done = tasks.filter((x) => x.status === 'done').length;

  return (
    <div
      className="flex flex-col gap-3"
      onPaste={onPaste}
      tabIndex={-1}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
      }}
    >
      <div
        className={`rounded-xl border-2 border-dashed p-5 text-center transition ${
          dragging ? 'border-indigo-400 bg-indigo-500/10' : 'border-white/10 bg-slate-950/40'
        }`}
      >
        <p className="text-sm font-medium text-slate-200">{t('upload.dropHere')}</p>
        <p className="mt-1 text-[11px] text-slate-500">
          .glb · .gltf · .fbx · .obj · .json · PNG · JPG · WEBP — max {MAX_FILE_BYTES / 1024 / 1024} MB
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Button size="sm" onClick={() => fileInputRef.current?.click()}>{t('upload.browse')}</Button>
          <Button size="sm" variant="secondary" onClick={() => cameraInputRef.current?.click()}>{t('upload.camera')}</Button>
          <Button size="sm" variant="secondary" onClick={() => libraryInputRef.current?.click()}>{t('upload.library')}</Button>
          <Button size="sm" variant="ghost" onClick={() => navigator.clipboard?.readText().then(() => undefined)}>{t('upload.paste')}</Button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".glb,.gltf,.fbx,.obj,.json,.mtl,.png,.jpg,.jpeg,.webp,.ktx2,.basis,.exr,.hdr,.svg,.mp4,.wav,.txt,.blend,.usdz"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {/* Mobile native capture: camera + photo library */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={libraryInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <Button size="sm" variant="ghost" onClick={() => setShowSettings((s) => !s)}>
          {t('upload.settings')}
        </Button>
        <Badge tone={pending > 0 ? 'sky' : 'emerald'}>
          {done}/{tasks.length} {t('upload.done').toLowerCase()}
        </Badge>
        {tasks.some((x) => x.converted) && <Badge tone="indigo">{t('upload.compressed')}</Badge>}
      </div>

      {showSettings && (
        <div className="grid gap-3 rounded-xl border border-white/10 bg-slate-950/50 p-3 sm:grid-cols-2">
          <Checkbox
            label={t('upload.resize')}
            description="Resize in the browser before uploading"
            checked={settings.resizeImages}
            onChange={(e) => setSettings((s) => ({ ...s, resizeImages: e.target.checked }))}
          />
          <div className="space-y-1">
            <label htmlFor="maxdim" className="block text-[11px] text-slate-400">{t('upload.maxDimension')}</label>
            <Input
              id="maxdim"
              type="number"
              min={256}
              max={4096}
              step={128}
              value={settings.maxDimension}
              onChange={(e) => setSettings((s) => ({ ...s, maxDimension: Number(e.target.value) || 2048 }))}
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="quality" className="block text-[11px] text-slate-400">
              {t('upload.quality')} — {Math.round(settings.quality * 100)}%
            </label>
            <input
              id="quality"
              type="range"
              min={0.4}
              max={0.95}
              step={0.01}
              value={settings.quality}
              onChange={(e) => setSettings((s) => ({ ...s, quality: Number(e.target.value) }))}
              className="w-full accent-indigo-500"
            />
          </div>
          <Checkbox
            label={t('upload.heic')}
            description="Convert HEIC captures from iPhone to JPEG"
            checked={settings.convertHeic}
            onChange={(e) => setSettings((s) => ({ ...s, convertHeic: e.target.checked }))}
          />
          <Checkbox
            label={t('upload.chunked')}
            description="Files above 8 MB upload in resumable chunks"
            checked={settings.chunkThreshold > 0}
            onChange={(e) => setSettings((s) => ({ ...s, chunkThreshold: e.target.checked ? 8 * 1024 * 1024 : Number.MAX_SAFE_INTEGER }))}
          />
        </div>
      )}

      {tasks.length > 0 && (
        <ul className="space-y-2">
          {tasks.map((task) => (
            <li key={task.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
              <div className="flex items-start gap-3">
                {task.previewUrl ? (
                  <img src={task.previewUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/5 text-slate-500">
                    <FileJson className="h-5 w-5" aria-hidden />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-xs font-medium text-slate-200">{task.name}</p>
                    {isHeic(task.file) && <Badge tone="amber">HEIC</Badge>}
                    {task.converted && <Badge tone="indigo">→ JPEG</Badge>}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {(task.size / 1024).toFixed(0)} KB
                    {task.outputSize ? ` → ${(task.outputSize / 1024).toFixed(0)} KB` : ''}
                    {task.chunks ? ` · ${task.chunks.received}/${task.chunks.total} chunks` : ''}
                  </p>
                  <Progress value={task.progress} className="mt-2" />
                  {task.error && (
                    <p className="mt-1.5 text-[11px] text-rose-400" role="alert">
                      {task.error === 'HEIC_UNSUPPORTED' ? t('upload.heicUnsupported') : task.error}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusPill status={task.status} label={t} />
                  <div className="flex gap-1">
                    {(task.status === 'uploading' || task.status === 'preparing') && (
                      <button type="button" onClick={() => uploader?.cancel(task.id)} className="rounded-md p-1 text-slate-500 transition hover:text-rose-300 focus-ring" aria-label={t('upload.cancel')}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                    {(task.status === 'error' || task.status === 'canceled') && (
                      <button type="button" onClick={() => uploader?.retry(task.id)} className="rounded-md p-1 text-slate-500 transition hover:text-indigo-300 focus-ring" aria-label={t('upload.retry')}>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                    {task.status === 'done' && task.asset?.public_url && (
                      <a
                        href={task.asset.public_url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-md p-1 text-slate-500 transition hover:text-indigo-300 focus-ring"
                        aria-label={t('common.download')}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {tasks.length === 0 && (
        <p className="flex items-center justify-center gap-2 py-4 text-[11px] text-slate-600">
          <Plus className="h-3.5 w-3.5" aria-hidden /> {t('upload.queued')} — 0
        </p>
      )}
    </div>
  );
}

function StatusPill({ status, label }: { status: UploadTask['status']; label: (k: string) => string }) {
  const map: Record<string, { tone: string; text: string }> = {
    queued: { tone: 'bg-slate-700 text-slate-300', text: label('upload.pending') },
    preparing: { tone: 'bg-sky-600/80 text-white', text: label('upload.pending') },
    uploading: { tone: 'bg-indigo-600/80 text-white', text: label('upload.uploading') },
    processing: { tone: 'bg-violet-600/80 text-white', text: label('upload.uploading') },
    done: { tone: 'bg-emerald-600/80 text-white', text: label('upload.done') },
    error: { tone: 'bg-rose-600/80 text-white', text: label('upload.failed') },
    canceled: { tone: 'bg-slate-600/80 text-white', text: label('upload.canceled') },
  };
  const item = map[status] ?? map.queued;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${item.tone}`}>
      {item.text}
    </span>
  );
}
