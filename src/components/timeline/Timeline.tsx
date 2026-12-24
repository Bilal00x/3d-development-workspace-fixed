import { useMemo, useState } from 'react';
import { Diamond, Pause, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useScene } from '../../contexts/SceneContext';
import { usePrefs } from '../../contexts/PrefsContext';
import { Button } from '../ui/Button';
import { Select } from '../ui/Input';
import { Badge } from '../ui/Primitives';
import {
  sampleAnimation, type EasingName, type Keyframe, type NodeAnimation, type SceneNode, type Vec3,
} from '../../lib/scene';

const EASINGS: EasingName[] = ['linear', 'easeInQuad', 'easeOutQuad', 'easeInOutCubic', 'easeOutBack', 'step'];
const PROPERTIES: NodeAnimation['property'][] = ['position', 'rotation', 'scale'];

/**
 * Keyframe timeline: add/remove keys, pick easing and scrub the playhead.
 */
export default function Timeline() {
  const { setDoc, selectedNode, selectedId, playbackTime, setPlaybackTime, playing, setPlaying, duration } = useScene();
  const { t } = usePrefs();
  const [property, setProperty] = useState<NodeAnimation['property']>('position');

  const track = useMemo(() => {
    if (!selectedNode) return null;
    return selectedNode.animations?.find((a) => a.property === property) ?? null;
  }, [selectedNode, property]);

  const keys = track?.keys ?? [];

  const updateKeys = (next: Keyframe[]) => {
    if (!selectedId) return;
    setDoc((d) => ({
      ...d,
      nodes: mapNodes(d.nodes, (node) => {
        if (node.id !== selectedId) return node;
        const animations = (node.animations ?? []).filter((a) => a.property !== property);
        if (next.length) animations.push({ property, keys: next });
        return { ...node, animations };
      }),
    }));
  };

  const addKeyframe = () => {
    const value: Vec3 = selectedNode
      ? property === 'position'
        ? [...selectedNode.transform.position] as Vec3
        : property === 'rotation'
          ? [...selectedNode.transform.rotation] as Vec3
          : [...selectedNode.transform.scale] as Vec3
      : [0, 0, 0];
    const next = [...keys, { t: Number(playbackTime.toFixed(2)), v: value, easing: 'linear' as EasingName }];
    next.sort((a, b) => a.t - b.t);
    updateKeys(next);
  };

  const removeKeyframe = (index: number) => {
    updateKeys(keys.filter((_, i) => i !== index));
  };

  const changeEasing = (index: number, easing: EasingName) => {
    updateKeys(keys.map((k, i) => (i === index ? { ...k, easing } : k)));
  };

  const preview = track ? sampleAnimation(track, playbackTime) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-white/10 p-0.5" role="group" aria-label={t('timeline.keys')}>
          {PROPERTIES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProperty(p)}
              aria-pressed={property === p}
              className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize transition focus-ring ${
                property === p ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400 hover:bg-white/10'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" aria-hidden />} onClick={addKeyframe} disabled={!selectedNode}>
          {t('timeline.addKey')}
        </Button>

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant={playing ? 'secondary' : 'primary'}
            onClick={() => setPlaying(!playing)}
            disabled={!selectedNode}
            icon={playing ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
          >
            {playing ? t('timeline.pause') : t('timeline.play')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setPlaying(false);
              setPlaybackTime(0);
            }}
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
          >
            {t('timeline.stop')}
          </Button>
        </div>

        <label className="flex items-center gap-2 text-[11px] text-slate-400">
          {t('timeline.duration')}
          <input
            type="range"
            min={0}
            max={Math.max(duration, 4)}
            step={0.05}
            value={playbackTime}
            onChange={(e) => setPlaybackTime(Number(e.target.value))}
            className="w-40 accent-indigo-500"
            aria-label={t('timeline.frame')}
          />
          <span className="w-12 font-mono text-slate-300">{playbackTime.toFixed(2)}s</span>
        </label>

        {preview && (
          <Badge tone="indigo">
            {preview.map((v) => v.toFixed(2)).join(' / ')}
          </Badge>
        )}
      </div>

      {!selectedNode ? (
        <p className="rounded-xl border border-white/10 bg-slate-900/50 px-4 py-8 text-center text-xs text-slate-500">
          {t('timeline.noObject')}
        </p>
      ) : (
        <div className="space-y-2">
          <div className="relative h-16 overflow-hidden rounded-xl border border-white/10 bg-slate-950/60">
            <div className="absolute inset-0 flex items-end">
              {Array.from({ length: Math.max(1, Math.ceil(duration)) }).map((_, i) => (
                <div key={i} className="flex-1 border-e border-white/5 text-[9px] text-slate-600" style={{ height: '100%' }}>
                  <span className="ms-1">{i}s</span>
                </div>
              ))}
            </div>
            {keys.map((key, index) => (
              <button
                key={`${key.t}-${index}`}
                type="button"
                onClick={() => setPlaybackTime(key.t)}
                style={{ insetInlineStart: `${(key.t / Math.max(duration, 1)) * 100}%` }}
                className="absolute bottom-3 -translate-x-1/2 text-indigo-300 transition hover:scale-125 focus-ring"
                aria-label={`Keyframe at ${key.t}s`}
              >
                <Diamond className="h-4 w-4 fill-indigo-400/80" aria-hidden />
              </button>
            ))}
            <div
              className="absolute bottom-0 top-0 w-0.5 bg-rose-400"
              style={{ insetInlineStart: `${(playbackTime / Math.max(duration, 1)) * 100}%` }}
            />
          </div>

          <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
            {keys.length === 0 && (
              <li className="bg-slate-900/40 px-3 py-6 text-center text-xs text-slate-500">
                No {property} keyframes yet — add one at the playhead.
              </li>
            )}
            {keys.map((key, index) => (
              <li key={`${key.t}-${index}`} className="flex items-center gap-3 bg-slate-900/40 px-3 py-2">
                <span className="w-16 font-mono text-[11px] text-slate-300">{key.t.toFixed(2)}s</span>
                <span className="flex-1 font-mono text-[11px] text-slate-500">
                  {key.v.map((v) => v.toFixed(2)).join(' · ')}
                </span>
                <Select
                  value={key.easing}
                  onChange={(e) => changeEasing(index, e.target.value as EasingName)}
                  aria-label={t('timeline.easing')}
                  className="h-8 w-36 text-[11px]"
                >
                  {EASINGS.map((easing) => (
                    <option key={easing} value={easing}>{easing}</option>
                  ))}
                </Select>
                <button
                  type="button"
                  onClick={() => removeKeyframe(index)}
                  className="rounded-md p-1 text-slate-500 transition hover:text-rose-300 focus-ring"
                  aria-label={t('common.delete')}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Immutable map over the scene tree. */
function mapNodes(nodes: SceneNode[], mapper: (node: SceneNode) => SceneNode): SceneNode[] {
  return nodes.map((node) => {
    const mapped = mapper(node);
    return { ...mapped, children: mapNodes(node.children, mapper) };
  });
}
