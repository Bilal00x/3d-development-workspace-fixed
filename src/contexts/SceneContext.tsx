import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { useToast } from './ToastContext';
import {
  cloneNode, emptyDocument, findNode, insertNode, removeNode, updateNode,
  type SceneDocument, type SceneNode,
} from '../lib/scene';
import type { Asset, SceneVersion } from '../lib/types';

interface SceneContextValue {
  projectId: number;
  doc: SceneDocument;
  setDoc: (updater: (doc: SceneDocument) => SceneDocument) => void;
  applyDocument: (doc: SceneDocument) => void;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  selectedNode: SceneNode | null;
  sceneAsset: Asset | null;
  versions: SceneVersion[];
  refreshVersions: () => Promise<void>;
  saveVersion: (label?: string, note?: string) => Promise<void>;
  autosaveState: 'idle' | 'saving' | 'saved';
  playbackTime: number;
  setPlaybackTime: (time: number | ((prev: number) => number)) => void;
  playing: boolean;
  setPlaying: (value: boolean) => void;
  duration: number;
  addNode: (node: SceneNode, parentId?: string | null) => void;
  duplicateNode: (id: string) => void;
  removeNodeById: (id: string) => void;
  renameNode: (id: string, name: string) => void;
  patchVisible: (id: string, visible: boolean) => void;
  patchTransform: (id: string, patch: Partial<SceneNode['transform']>) => void;
  patchMaterial: (id: string, patch: Partial<SceneNode['material']>) => void;
  replaceNode: (id: string, asset: Asset) => void;
}

const SceneContext = createContext<SceneContextValue | null>(null);

/**
 * Shared scene state for the project workspace: the document, selection,
 * version history and timeline playback are shared between the editor, the
 * timeline and the version history tabs.
 */
export function SceneProvider({ projectId, children }: { projectId: number; children: ReactNode }) {
  const toast = useToast();
  const [doc, setDocState] = useState<SceneDocument>(() => emptyDocument());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [versions, setVersions] = useState<SceneVersion[]>([]);
  const [sceneAsset, setSceneAsset] = useState<Asset | null>(null);
  const [autosaveState, setAutosaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const loadedRef = useRef(false);
  const autosaveTimer = useRef<number | undefined>(undefined);

  const setDoc = useCallback((updater: (doc: SceneDocument) => SceneDocument) => {
    setDocState((prev) => ({ ...updater(prev), updatedAt: new Date().toISOString() }));
  }, []);

  const applyDocument = useCallback((next: SceneDocument) => {
    setDocState({ ...next, updatedAt: new Date().toISOString() });
    setSelectedId(null);
  }, []);

  const refreshVersions = useCallback(async () => {
    try {
      const res = await api.get<{ versions: SceneVersion[] }>('/scene-versions', { project_id: projectId });
      setVersions(res.versions || []);
    } catch (err) {
      console.error(err);
    }
  }, [projectId]);

  // Load (or create) the scene asset + latest version.
  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    (async () => {
      try {
        const assetsRes = await api.get<{ assets: Asset[] }>('/assets', { project_id: projectId });
        const assets = assetsRes.assets || [];
        let scene = assets.find((a) => a.kind === 'scene');
        if (!scene) {
          const created = await api.post<{ asset: Asset }>('/assets', {
            project_id: projectId,
            name: 'Main Scene',
            kind: 'scene',
            original_name: 'main-scene.json',
            mime_type: 'application/json',
            extension: 'json',
            size_bytes: 0,
          });
          scene = created.asset;
          setSceneAsset(created.asset);
        } else {
          setSceneAsset(scene);
        }

        const versionsRes = await api.get<{ versions: SceneVersion[] }>('/scene-versions', {
          project_id: projectId,
          asset_id: scene.id,
        });
        const list = versionsRes.versions || [];
        setVersions(list);
        const latest = list.find((v) => !v.autosave) ?? list[0];
        if (latest?.data) {
          setDocState({ ...emptyDocument(scene.name), ...latest.data });
        } else {
          setDocState(emptyDocument(scene.name));
        }
      } catch (err) {
        console.error('[scene] failed to load', err);
        toast.error('Could not load the scene', err instanceof Error ? err.message : undefined);
      }
    })();
  }, [projectId, toast]);

  // Autosave (debounced) — keeps the newest snapshot in the version history.
  useEffect(() => {
    if (!loadedRef.current) return;
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(async () => {
      if (!sceneAsset) return;
      setAutosaveState('saving');
      try {
        await api.post('/scene-versions', {
          project_id: projectId,
          asset_id: sceneAsset.id,
          label: 'Autosave',
          autosave: true,
          document: doc,
        });
        setAutosaveState('saved');
      } catch {
        setAutosaveState('idle');
      }
    }, 2500);
    return () => {
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    };
  }, [doc, projectId, sceneAsset]);

  const saveVersion = useCallback(async (label?: string, note?: string) => {
    if (!sceneAsset) return;
    try {
      await api.post('/scene-versions', {
        project_id: projectId,
        asset_id: sceneAsset.id,
        label: label || `Version ${versions.length + 1}`,
        note,
        document: doc,
      });
      await refreshVersions();
      toast.success('Scene version saved');
    } catch (err) {
      toast.error('Could not save the version', err instanceof Error ? err.message : undefined);
    }
  }, [doc, projectId, sceneAsset, versions.length, refreshVersions, toast]);

  const selectedNode = useMemo(() => (selectedId ? findNode(doc.nodes, selectedId) : null), [doc.nodes, selectedId]);

  const duration = useMemo(() => {
    let max = 4;
    const visit = (nodes: SceneNode[]) => {
      nodes.forEach((node) => {
        node.animations?.forEach((anim) => {
          anim.keys.forEach((key) => {
            max = Math.max(max, key.t + 1);
          });
        });
        visit(node.children);
      });
    };
    visit(doc.nodes);
    return max;
  }, [doc.nodes]);

  const value = useMemo<SceneContextValue>(() => ({
    projectId,
    doc,
    setDoc,
    applyDocument,
    selectedId,
    setSelectedId,
    selectedNode,
    sceneAsset,
    versions,
    refreshVersions,
    saveVersion,
    autosaveState,
    playbackTime,
    setPlaybackTime,
    playing,
    setPlaying,
    duration,
    addNode: (node, parentId) =>
      setDoc((prev) => ({ ...prev, nodes: insertNode(prev.nodes, parentId ?? null, node) })),
    duplicateNode: (id) =>
      setDoc((prev) => {
        const source = findNode(prev.nodes, id);
        if (!source) return prev;
        const clone = cloneNode(source);
        clone.transform.position = [...source.transform.position] as [number, number, number];
        clone.transform.position[0] += 0.6;
        clone.transform.position[2] += 0.6;
        return { ...prev, nodes: insertNode(prev.nodes, null, clone) };
      }),
    removeNodeById: (id) => {
      setDoc((prev) => ({ ...prev, nodes: removeNode(prev.nodes, id) }));
      setSelectedId((current) => (current === id ? null : current));
    },
    renameNode: (id, name) =>
      setDoc((prev) => ({
        ...prev,
        nodes: updateNode(prev.nodes, id, (node) => ({ ...node, name })),
      })),
    patchVisible: (id, visible) =>
      setDoc((prev) => ({
        ...prev,
        nodes: updateNode(prev.nodes, id, (node) => ({ ...node, visible })),
      })),
    patchTransform: (id, patch) =>
      setDoc((prev) => ({
        ...prev,
        nodes: updateNode(prev.nodes, id, (node) => ({
          ...node,
          transform: { ...node.transform, ...patch },
        })),
      })),
    patchMaterial: (id, patch) =>
      setDoc((prev) => ({
        ...prev,
        nodes: updateNode(prev.nodes, id, (node) => ({
          ...node,
          material: { ...(node.material ?? {}), ...patch } as SceneNode['material'],
        })),
      })),
    replaceNode: (id, asset) =>
      setDoc((prev) => ({
        ...prev,
        nodes: updateNode(prev.nodes, id, (node) => ({
          ...node,
          kind: 'model',
          format: asset.extension,
          assetId: asset.id,
          url: asset.source_url || asset.public_url,
          name: asset.name,
          stats: undefined,
        })),
      })),
  }), [
    projectId, doc, setDoc, applyDocument, selectedId, selectedNode, sceneAsset, versions,
    refreshVersions, saveVersion, autosaveState, playbackTime, playing, duration,
  ]);

  return <SceneContext.Provider value={value}>{children}</SceneContext.Provider>;
}

export function useScene(): SceneContextValue {
  const ctx = useContext(SceneContext);
  if (!ctx) throw new Error('useScene must be used inside a SceneProvider');
  return ctx;
}
