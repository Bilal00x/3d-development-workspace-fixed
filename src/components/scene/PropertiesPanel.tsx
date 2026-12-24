import { useEffect, useState } from 'react';
import { Crosshair, Copy, FileUp, Trash2 } from 'lucide-react';
import { DEFAULT_MATERIAL, type MaterialSpec, type SceneNode, type Vec3 } from '../../lib/scene';
import MaterialPreview from '../three/MaterialPreview';
import { usePrefs } from '../../contexts/PrefsContext';
import { Checkbox } from '../ui/Input';

interface Props {
  node: SceneNode | null;
  onTransform: (patch: Partial<SceneNode['transform']>) => void;
  onMaterial: (patch: Partial<MaterialSpec>) => void;
  onVisible: (visible: boolean) => void;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onFocus: () => void;
  onReplace: () => void;
}

function NumberField({
  label,
  value,
  step = 0.1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(Number(value.toFixed(3)))), [value]);
  return (
    <label className="flex items-center gap-2 text-[11px] text-slate-400">
      <span className="w-4 shrink-0 text-end font-mono text-slate-500">{label}</span>
      <input
        type="number"
        step={step}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const n = Number(draft);
          if (!Number.isNaN(n)) onChange(n);
          else setDraft(String(Number(value.toFixed(3))));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        className="w-full rounded-md border border-white/10 bg-slate-950/60 px-2 py-1 font-mono text-[11px] text-slate-200 focus-ring"
        aria-label={`${label} value`}
      />
    </label>
  );
}

/** Transform + material inspector for the selected scene object. */
export default function PropertiesPanel({
  node,
  onTransform,
  onMaterial,
  onVisible,
  onRename,
  onDuplicate,
  onRemove,
  onFocus,
  onReplace,
}: Props) {
  const { t } = usePrefs();
  const [name, setName] = useState(node?.name ?? '');

  useEffect(() => setName(node?.name ?? ''), [node?.name]);

  if (!node) {
    return (
      <p className="px-3 py-6 text-center text-xs text-slate-500">{t('scene.noSelection')}</p>
    );
  }

  const material: MaterialSpec = node.material ?? DEFAULT_MATERIAL;
  const setVec = (key: keyof SceneNode['transform'], index: number, value: number) => {
    const current = node.transform[key] as Vec3;
    const next: Vec3 = [...current] as Vec3;
    next[index] = value;
    onTransform({ [key]: next } as Partial<SceneNode['transform']>);
  };

  return (
    <div className="space-y-4 p-3">
      <div className="space-y-1.5">
        <label htmlFor="node-name" className="block text-[11px] font-medium text-slate-400">{t('scene.hierarchy')}</label>
        <input
          id="node-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== node.name && onRename(name.trim())}
          className="w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-1.5 text-sm text-slate-100 focus-ring"
        />
        <div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" onClick={onFocus} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-400 transition hover:text-slate-100 focus-ring">
            <Crosshair className="h-3.5 w-3.5" aria-hidden /> {t('scene.focus')}
          </button>
          <button type="button" onClick={onDuplicate} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-400 transition hover:text-slate-100 focus-ring">
            <Copy className="h-3.5 w-3.5" aria-hidden /> {t('scene.duplicate')}
          </button>
          <button type="button" onClick={onReplace} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-400 transition hover:text-slate-100 focus-ring">
            <FileUp className="h-3.5 w-3.5" aria-hidden /> {t('scene.replace')}
          </button>
          <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 px-2 py-1 text-[11px] text-rose-300 transition hover:bg-rose-500/10 focus-ring">
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> {t('scene.remove')}
          </button>
        </div>
      </div>

      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t('scene.transform')}</h3>
        <div className="space-y-2.5">
          {(['position', 'rotation', 'scale'] as const).map((key) => (
            <div key={key} className="space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-600">{t(`scene.${key}`)}</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['x', 'y', 'z'] as const).map((axis, index) => (
                  <NumberField
                    key={axis}
                    label={axis.toUpperCase()}
                    value={node.transform[key][index]}
                    step={key === 'scale' ? 0.05 : key === 'rotation' ? 0.05 : 0.1}
                    onChange={(v) => setVec(key, index, v)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t('scene.material')}</h3>
        <MaterialPreview material={material} onChange={(patch) => onMaterial(patch)} />
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[11px] text-slate-400">
              <span>{t('scene.baseColor')}</span>
              <input
                type="color"
                value={material.color}
                onChange={(e) => onMaterial({ color: e.target.value })}
                className="h-8 w-full cursor-pointer rounded-md border border-white/10 bg-slate-950/60 px-1 focus-ring"
              />
            </label>
            <label className="space-y-1 text-[11px] text-slate-400">
              <span>{t('scene.emissive')}</span>
              <input
                type="color"
                value={material.emissive}
                onChange={(e) => onMaterial({ emissive: e.target.value })}
                className="h-8 w-full cursor-pointer rounded-md border border-white/10 bg-slate-950/60 px-1 focus-ring"
              />
            </label>
          </div>
          <label className="block space-y-1 text-[11px] text-slate-400">
            <span className="flex justify-between">
              <span>{t('scene.metalness')}</span>
              <span className="font-mono text-slate-500">{material.metalness.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={material.metalness}
              onChange={(e) => onMaterial({ metalness: Number(e.target.value) })}
              className="w-full accent-indigo-500"
            />
          </label>
          <label className="block space-y-1 text-[11px] text-slate-400">
            <span className="flex justify-between">
              <span>{t('scene.roughness')}</span>
              <span className="font-mono text-slate-500">{material.roughness.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={material.roughness}
              onChange={(e) => onMaterial({ roughness: Number(e.target.value) })}
              className="w-full accent-indigo-500"
            />
          </label>
          <label className="block space-y-1 text-[11px] text-slate-400">
            <span className="flex justify-between">
              <span>{t('scene.opacity')}</span>
              <span className="font-mono text-slate-500">{Math.round(material.opacity * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.01}
              value={material.opacity}
              onChange={(e) => onMaterial({ opacity: Number(e.target.value), transparent: Number(e.target.value) < 1 })}
              className="w-full accent-indigo-500"
            />
          </label>
          <div className="grid gap-1.5 pt-1">
            <Checkbox
              label={t('scene.wireframe')}
              checked={material.wireframe}
              onChange={(e) => onMaterial({ wireframe: e.target.checked })}
            />
            <Checkbox
              label={t('scene.doubleSided')}
              checked={material.doubleSided}
              onChange={(e) => onMaterial({ doubleSided: e.target.checked })}
            />
            <Checkbox
              label={t('scene.visible')}
              checked={node.visible}
              onChange={(e) => onVisible(e.target.checked)}
            />
          </div>
        </div>
      </section>

      {node.stats && (
        <section className="rounded-lg border border-white/10 bg-slate-950/40 p-2.5 text-[11px] text-slate-400">
          <p className="mb-1 font-semibold text-slate-300">{t('scene.stats')}</p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <span>{t('scene.triangles')}: <span className="font-mono text-slate-200">{node.stats.triangles.toLocaleString()}</span></span>
            <span>{t('scene.geometries')}: <span className="font-mono text-slate-200">{node.stats.meshes}</span></span>
            <span>{t('scene.textures')}: <span className="font-mono text-slate-200">{node.stats.textures}</span></span>
            <span>{t('scene.nodes')}: <span className="font-mono text-slate-200">{node.stats.vertices.toLocaleString()}</span></span>
          </div>
        </section>
      )}
    </div>
  );
}
