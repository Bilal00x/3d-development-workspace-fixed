import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Grid3x3, Layers, RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react';
import SceneViewport, { type SceneViewportHandle } from '../components/three/SceneViewport';
import type { PerfStats } from '../components/three/viewerEngine';
import SceneToolbar from '../components/scene/SceneToolbar';
import HierarchyTree from '../components/scene/HierarchyTree';
import PropertiesPanel from '../components/scene/PropertiesPanel';
import AssistantPanel from '../components/assistant/AssistantPanel';
import { api } from '../lib/api';
import { useScene } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Badge, Card } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import type { Asset } from '../lib/types';
import {
  createGroupNode, createModelNode, createPrimitiveNode, parseSceneJson, PRIMITIVES,
  type EnvironmentPreset, type PrimitiveKind,
} from '../lib/scene';
import { analyseScene } from '../lib/ai';
import { extensionOf } from '../lib/uploader';

export default function SceneEditorPage() {
  const {
    doc, setDoc, selectedId, setSelectedId, selectedNode, addNode, duplicateNode,
    removeNodeById, renameNode, patchTransform, patchMaterial, patchVisible, replaceNode, saveVersion,
    autosaveState, playbackTime, setPlaybackTime, playing, setPlaying, duration, sceneAsset,
  } = useScene();
  const { t } = usePrefs();
  const toast = useToast();
  const viewportRef = useRef<SceneViewportHandle>(null);
  const [gizmo, setGizmo] = useState<'translate' | 'rotate' | 'scale' | null>('translate');
  const [stats, setStats] = useState<PerfStats | null>(null);
  const [loading, setLoading] = useState<{ label: string; percent: number } | null>(null);
  const [showHierarchy, setShowHierarchy] = useState(true);
  const [showProperties, setShowProperties] = useState(true);
  const [showPerf, setShowPerf] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<string | null>(null);
  const [modelAssets, setModelAssets] = useState<Asset[]>([]);
  const [primitiveOpen, setPrimitiveOpen] = useState(false);
  const [importError, setImportError] = useState('');

  const warnings = useMemo(() => analyseScene(doc).filter((i) => i.severity !== 'info'), [doc]);

  // Load model assets for the "replace object" flow.
  useEffect(() => {
    api.get<{ assets: Asset[] }>('/assets', { project_id: doc ? undefined : undefined })
      .catch(() => undefined);
  }, []);

  const loadModelAssets = useCallback(async () => {
    const res = await api.get<{ assets: Asset[] }>('/assets', { project_id: Number(window.location.pathname.split('/')[2]) });
    setModelAssets((res.assets || []).filter((a) => a.kind === 'model'));
  }, []);

  useEffect(() => {
    void loadModelAssets();
  }, [loadModelAssets]);

  // Keyboard shortcuts for the editor.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          void saveVersion();
        }
        if (e.key.toLowerCase() === 'd' && selectedId) {
          e.preventDefault();
          duplicateNode(selectedId);
        }
        return;
      }
      switch (e.key.toLowerCase()) {
        case 'w': setGizmo('translate'); break;
        case 'e': setGizmo('rotate'); break;
        case 'r': setGizmo('scale'); break;
        case 'g': setShowHierarchy((v) => !v); break;
        case 'f': if (selectedId) viewportRef.current?.focus(selectedId); break;
        case '1': setDoc((d) => ({ ...d, environment: 'studio' })); break;
        case '2': setDoc((d) => ({ ...d, environment: 'sunset' })); break;
        case '3': setDoc((d) => ({ ...d, environment: 'night' })); break;
        case 'delete':
        case 'backspace':
          if (selectedId) removeNodeById(selectedId);
          break;
        default: break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedId, saveVersion, duplicateNode, removeNodeById, setDoc]);

  // Timeline playback drives the viewport preview.
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setPlaybackTime((time) => {
        const next = time + 0.05;
        if (next >= duration) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
    }, 50);
    return () => window.clearInterval(id);
  }, [playing, duration, setPlaying, setPlaybackTime]);

  const importFiles = async (files: FileList | File[]) => {
    setImportError('');
    for (const file of Array.from(files)) {
      const ext = extensionOf(file.name);
      if (ext === 'json') {
        try {
          const text = await file.text();
          const parsed = parseSceneJson(JSON.parse(text));
          if (parsed.nodes.length) {
            setDoc((d) => ({ ...d, nodes: [...d.nodes, ...parsed.nodes] }));
            toast.success(`${file.name} imported`, `${parsed.nodes.length} objects`);
          } else {
            setImportError(`${file.name}: no objects found in the JSON scene description`);
          }
        } catch {
          setImportError(`${file.name}: invalid JSON`);
        }
        continue;
      }

      if (!['glb', 'gltf', 'fbx', 'obj'].includes(ext)) {
        setImportError(`${file.name}: only .glb, .gltf, .fbx, .obj and .json can be imported into the scene`);
        continue;
      }

      setLoading({ label: `Uploading ${file.name}`, percent: 5 });
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.onerror = () => reject(new Error('read failed'));
          reader.readAsDataURL(file);
        });
        const res = await api.post<{ asset: Asset }>('/uploads', {
          project_id: Number(window.location.pathname.split('/')[2]),
          filename: file.name,
          name: file.name.replace(/\.[^.]+$/, ''),
          mime_type: file.type || 'application/octet-stream',
          size: file.size,
          data: base64,
        });
        const asset = res.asset;
        const node = createModelNode(asset);
        node.format = ext;
        node.url = asset.public_url;
        addNode(node);
        setSelectedId(node.id);
        toast.success(`${file.name} added to the scene`);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : `Could not import ${file.name}`);
      } finally {
        setLoading(null);
      }
    }
  };

  const addPrimitive = (kind: PrimitiveKind) => {
    const node = createPrimitiveNode(kind);
    addNode(node);
    setSelectedId(node.id);
    setPrimitiveOpen(false);
  };

  const handleAddChild = (parentId: string) => {
    if (parentId === '__group__') {
      const node = createGroupNode();
      addNode(node, null);
      setSelectedId(node.id);
      return;
    }
    setPrimitiveOpen(true);
  };

  const screenshot = () => {
    const url = viewportRef.current?.screenshot();
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.name || 'scene'}-preview.png`;
    link.click();
  };

  const clearScene = () => {
    setDoc((d) => ({ ...d, nodes: [] }));
    setSelectedId(null);
    toast.info('Scene cleared');
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-3">
        <Card className="overflow-hidden">
          <SceneToolbar
            environment={doc.environment}
            onEnvironment={(preset: EnvironmentPreset) => setDoc((d) => ({ ...d, environment: preset }))}
            gizmo={gizmo}
            onGizmo={setGizmo}
            onImport={importFiles}
            onScreenshot={screenshot}
            showGrid={doc.showGrid}
            onGrid={(value) => setDoc((d) => ({ ...d, showGrid: value }))}
            showAxes={doc.showAxes}
            onAxes={(value) => setDoc((d) => ({ ...d, showAxes: value }))}
            loading={loading}
            warnings={warnings.map((w) => `${w.title}: ${w.detail}`)}
          />

          {importError && (
            <p className="border-b border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-300" role="alert">
              {importError}
            </p>
          )}

          <div className="relative h-[58vh] min-h-[380px] w-full sm:h-[62vh]">
            <SceneViewport
              ref={viewportRef}
              doc={doc}
              gizmo={gizmo}
              onSelect={setSelectedId}
              onProgress={(info) => setLoading(info.percent >= 100 ? null : info)}
              onStats={setStats}
              onTransform={(nodeId, transform) => patchTransform(nodeId, transform)}
              onLoaded={(nodeId, nodeStats) => {
                setDoc((d) => ({
                  ...d,
                  nodes: d.nodes.map((n) => (n.id === nodeId ? { ...n, stats: nodeStats } : n)),
                }));
              }}
            />

            {/* HUD */}
            <div className="pointer-events-none absolute bottom-3 start-3 flex flex-wrap gap-2">
              <span className="rounded-lg bg-slate-950/80 px-2 py-1 font-mono text-[11px] text-slate-300 backdrop-blur">
                {stats ? `${stats.fps} fps` : '— fps'} · {stats?.drawCalls ?? 0} calls · {((stats?.triangles ?? 0) / 1000).toFixed(1)}k tris
              </span>
              {autosaveState === 'saving' && (
                <span className="rounded-lg bg-slate-950/80 px-2 py-1 text-[11px] text-slate-400 backdrop-blur">
                  {t('scene.autosave')}…
                </span>
              )}
              {autosaveState === 'saved' && (
                <span className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-300 backdrop-blur">
                  ✓ {t('scene.autosave')}
                </span>
              )}
            </div>

            <div className="absolute end-3 top-3 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setShowPerf((v) => !v)}
                className="rounded-lg bg-slate-950/80 p-2 text-slate-300 backdrop-blur transition hover:text-indigo-300 focus-ring"
                aria-label={t('scene.stats')}
              >
                <Cpu className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setAssistantOpen((v) => !v)}
                className="rounded-lg bg-slate-950/80 p-2 text-slate-300 backdrop-blur transition hover:text-indigo-300 focus-ring"
                aria-label={t('ai.title')}
              >
                <Sparkles className="h-4 w-4" aria-hidden />
              </button>
            </div>

            {showPerf && stats && (
              <div className="absolute end-3 top-24 w-52 rounded-xl border border-white/10 bg-slate-950/90 p-3 text-[11px] text-slate-300 backdrop-blur">
                <p className="mb-2 font-semibold text-slate-100">{t('scene.stats')}</p>
                <dl className="space-y-1">
                  <div className="flex justify-between"><dt>{t('scene.fps')}</dt><dd className="font-mono">{stats.fps}</dd></div>
                  <div className="flex justify-between"><dt>{t('scene.drawCalls')}</dt><dd className="font-mono">{stats.drawCalls}</dd></div>
                  <div className="flex justify-between"><dt>{t('scene.triangles')}</dt><dd className="font-mono">{stats.triangles.toLocaleString()}</dd></div>
                  <div className="flex justify-between"><dt>{t('scene.geometries')}</dt><dd className="font-mono">{stats.geometries}</dd></div>
                  <div className="flex justify-between"><dt>{t('scene.textures')}</dt><dd className="font-mono">{stats.textures}</dd></div>
                </dl>
                {warnings.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-white/10 pt-2">
                    {warnings.map((w) => (
                      <p key={w.title} className="text-amber-300">▲ {w.title}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {assistantOpen && (
              <div className="absolute bottom-0 end-0 top-0 w-full max-w-sm overflow-y-auto border-s border-white/10 bg-slate-950/95 p-3 backdrop-blur sm:w-96">
                <AssistantPanel doc={doc} onClose={() => setAssistantOpen(false)} />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-slate-900/60 px-3 py-2">
            <Button size="sm" variant="secondary" icon={<Save className="h-3.5 w-3.5" aria-hidden />} onClick={() => void saveVersion()}>
              {t('scene.saveVersion')}
            </Button>
            <Button size="sm" variant="ghost" icon={<Grid3x3 className="h-3.5 w-3.5" aria-hidden />} onClick={() => viewportRef.current?.frameAll()}>
              Frame all
            </Button>
            <Button size="sm" variant="ghost" icon={<Layers className="h-3.5 w-3.5" aria-hidden />} onClick={() => setShowHierarchy((v) => !v)}>
              {t('scene.hierarchy')}
            </Button>
            <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />} onClick={clearScene}>
              {t('scene.clearScene')}
            </Button>
            {playing && (
              <Badge tone="sky">{t('timeline.play')}</Badge>
            )}
            <span className="ms-auto text-[11px] text-slate-500">
              {t('scene.nodes')}: {doc.nodes.length} · {t('timeline.frame')} {playbackTime.toFixed(1)}s
            </span>
          </div>
        </Card>
      </div>

      {/* Side panels */}
      <div className="space-y-3">
        {showHierarchy && (
          <Card>
            <header className="flex items-center justify-between border-b border-white/10 px-3 py-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('scene.hierarchy')}</h2>
              <button type="button" onClick={() => setShowHierarchy(false)} className="text-[11px] text-slate-500 hover:text-slate-200 focus-ring">
                {t('common.close')}
              </button>
            </header>
            <div className="max-h-[42vh] overflow-y-auto p-2">
              <HierarchyTree
                nodes={doc.nodes}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onToggleVisible={(id) => setDoc((d) => ({
                  ...d,
                  nodes: d.nodes.map((n) => (n.id === id ? { ...n, visible: !n.visible } : n)),
                }))}
                onDuplicate={duplicateNode}
                onRemove={removeNodeById}
                onAddChild={handleAddChild}
              />
            </div>
          </Card>
        )}

        {showProperties && (
          <Card>
            <header className="flex items-center justify-between border-b border-white/10 px-3 py-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('scene.properties')}</h2>
              <button type="button" onClick={() => setShowProperties(false)} className="text-[11px] text-slate-500 hover:text-slate-200 focus-ring">
                {t('common.close')}
              </button>
            </header>
            <div className="max-h-[52vh] overflow-y-auto">
              <PropertiesPanel
                node={selectedNode}
                onTransform={(patch) => selectedId && patchTransform(selectedId, patch)}
                onMaterial={(patch) => selectedId && patchMaterial(selectedId, patch)}
                onVisible={(visible) => selectedId && patchVisible(selectedId, visible)}
                onRename={(name) => selectedId && renameNode(selectedId, name)}
                onDuplicate={() => selectedId && duplicateNode(selectedId)}
                onRemove={() => selectedId && removeNodeById(selectedId)}
                onFocus={() => selectedId && viewportRef.current?.focus(selectedId)}
                onReplace={() => {
                  setReplaceTarget(selectedId);
                  void loadModelAssets();
                }}
              />
            </div>
          </Card>
        )}

        {!showHierarchy && (
          <Button size="sm" variant="ghost" onClick={() => setShowHierarchy(true)}>{t('scene.hierarchy')}</Button>
        )}
        {!showProperties && (
          <Button size="sm" variant="ghost" onClick={() => setShowProperties(true)}>{t('scene.properties')}</Button>
        )}
      </div>

      {/* Primitive picker */}
      <Modal open={primitiveOpen} onClose={() => setPrimitiveOpen(false)} title={t('scene.addPrimitive')} size="sm">
        <div className="grid grid-cols-2 gap-2">
          {PRIMITIVES.map((primitive) => (
            <button
              key={primitive.kind}
              type="button"
              onClick={() => addPrimitive(primitive.kind)}
              className="rounded-xl border border-white/10 bg-slate-900/60 px-3 py-3 text-xs text-slate-300 transition hover:border-indigo-400/50 hover:text-white focus-ring"
            >
              {primitive.label}
            </button>
          ))}
        </div>
      </Modal>

      {/* Replace object */}
      <Modal open={replaceTarget !== null} onClose={() => setReplaceTarget(null)} title={t('scene.replace')} size="md">
        {modelAssets.length === 0 ? (
          <p className="text-xs text-slate-500">No model assets in this project yet — upload a .glb/.fbx/.obj file first.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {modelAssets.map((asset) => (
              <li key={asset.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (replaceTarget) replaceNode(replaceTarget, asset);
                    setReplaceTarget(null);
                  }}
                  className="w-full rounded-xl border border-white/10 bg-slate-900/60 p-3 text-start transition hover:border-indigo-400/50 focus-ring"
                >
                  <span className="block truncate text-xs text-slate-200">{asset.name}</span>
                  <span className="mt-1 block text-[10px] text-slate-500">.{asset.extension}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {sceneAsset && (
        <p className="mt-2 text-center text-[11px] text-slate-600">
          {t('scene.saveVersion')} · {t('nav.versions')} · {doc.nodes.length} objects
          <Trash2 className="ms-2 inline h-3 w-3" aria-hidden />
        </p>
      )}
    </div>
  );
}
