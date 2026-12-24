import { useRef, useState } from 'react';
import { Camera, FileUp, Image as ImageIcon, Loader2, Move3d, Package, Rotate3d, Scale3d, TriangleAlert } from 'lucide-react';
import { Button } from '../ui/Button';
import { usePrefs } from '../../contexts/PrefsContext';
import type { EnvironmentPreset } from '../../lib/scene';

interface Props {
  environment: EnvironmentPreset;
  onEnvironment: (preset: EnvironmentPreset) => void;
  gizmo: 'translate' | 'rotate' | 'scale' | null;
  onGizmo: (mode: 'translate' | 'rotate' | 'scale' | null) => void;
  onImport: (files: FileList | File[]) => void;
  onScreenshot: () => void;
  showGrid: boolean;
  onGrid: (value: boolean) => void;
  showAxes: boolean;
  onAxes: (value: boolean) => void;
  loading: { label: string; percent: number } | null;
  warnings: string[];
}

const ACCEPT = '.glb,.gltf,.fbx,.obj,.json';

/** Viewer toolbar: import, gizmo modes, lighting presets and viewport toggles. */
export default function SceneToolbar({
  environment,
  onEnvironment,
  gizmo,
  onGizmo,
  onImport,
  onScreenshot,
  showGrid,
  onGrid,
  showAxes,
  onAxes,
  loading,
  warnings,
}: Props) {
  const { t } = usePrefs();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer?.files?.length) onImport(e.dataTransfer.files);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-slate-900/70 px-3 py-2 backdrop-blur">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`flex items-center gap-2 rounded-lg border border-dashed px-2 py-1 transition ${
          dragging ? 'border-indigo-400 bg-indigo-500/10' : 'border-white/10'
        }`}
      >
        <Package className="h-4 w-4 text-slate-500" aria-hidden />
        <Button size="sm" variant="secondary" icon={<FileUp className="h-3.5 w-3.5" aria-hidden />} onClick={() => inputRef.current?.click()}>
          {t('scene.import')}
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) onImport(e.target.files);
            e.target.value = '';
          }}
        />
        <span className="hidden text-[11px] text-slate-500 md:inline">{t('scene.importHint')}</span>
      </div>

      <div className="flex items-center gap-1 rounded-lg border border-white/10 p-0.5" role="group" aria-label={t('scene.orientation')}>
        {([
          { mode: 'translate' as const, icon: <Move3d className="h-4 w-4" aria-hidden />, label: t('scene.move') },
          { mode: 'rotate' as const, icon: <Rotate3d className="h-4 w-4" aria-hidden />, label: t('scene.rotate') },
          { mode: 'scale' as const, icon: <Scale3d className="h-4 w-4" aria-hidden />, label: t('scene.scaleMode') },
        ]).map((item) => (
          <button
            key={item.mode}
            type="button"
            onClick={() => onGizmo(gizmo === item.mode ? null : item.mode)}
            aria-pressed={gizmo === item.mode}
            title={item.label}
            className={`rounded-md p-1.5 transition focus-ring ${
              gizmo === item.mode ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400 hover:bg-white/10'
            }`}
          >
            {item.icon}
            <span className="sr-only">{item.label}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1 rounded-lg border border-white/10 p-0.5" role="group" aria-label={t('scene.environment')}>
        {(['studio', 'sunset', 'night'] as EnvironmentPreset[]).map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onEnvironment(preset)}
            aria-pressed={environment === preset}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition focus-ring ${
              environment === preset ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400 hover:bg-white/10'
            }`}
          >
            {t(`scene.env${preset.charAt(0).toUpperCase()}${preset.slice(1)}`)}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400">
        <input type="checkbox" checked={showGrid} onChange={(e) => onGrid(e.target.checked)} className="h-3.5 w-3.5 accent-indigo-500" />
        {t('scene.grid')}
      </label>
      <label className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400">
        <input type="checkbox" checked={showAxes} onChange={(e) => onAxes(e.target.checked)} className="h-3.5 w-3.5 accent-indigo-500" />
        {t('scene.axes')}
      </label>

      <div className="ms-auto flex items-center gap-2">
        {warnings.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] text-amber-300" title={warnings.join('\n')}>
            <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
            {warnings.length}
          </span>
        )}
        <Button size="sm" variant="ghost" icon={<Camera className="h-3.5 w-3.5" aria-hidden />} onClick={onScreenshot}>
          <span className="hidden sm:inline">PNG</span>
        </Button>
      </div>

      {loading && (
        <div className="flex w-full items-center gap-2 pt-1 text-[11px] text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          <span className="truncate">{loading.label}</span>
          <div className="h-1 w-32 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-indigo-500 transition-[width]" style={{ width: `${Math.min(100, loading.percent)}%` }} />
          </div>
        </div>
      )}
      <span className="sr-only">
        <ImageIcon aria-hidden /> {t('scene.import')}
      </span>
    </div>
  );
}
