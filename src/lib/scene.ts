import type { Asset } from './types';

/* ------------------------------------------------------------------ *
 * Portable scene document — the single source of truth for a scene.   *
 * It is stored verbatim in `scene_versions.data` and is what the      *
 * exporter, the timeline and the AI assistant all operate on.        *
 * ------------------------------------------------------------------ */

export type Vec3 = [number, number, number];

export interface Transform {
  position: Vec3;
  rotation: Vec3; // radians
  scale: Vec3;
}

export interface MaterialSpec {
  name: string;
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  transparent: boolean;
  wireframe: boolean;
  doubleSided: boolean;
  flatShading: boolean;
}

export type PrimitiveKind =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'plane'
  | 'torus'
  | 'icosahedron'
  | 'capsule';

export type EasingName = 'linear' | 'easeInQuad' | 'easeOutQuad' | 'easeInOutCubic' | 'easeOutBack' | 'step';

export interface Keyframe {
  t: number; // seconds
  v: Vec3;
  easing: EasingName;
}

export interface NodeAnimation {
  property: 'position' | 'rotation' | 'scale';
  keys: Keyframe[];
}

export interface NodeStats {
  triangles: number;
  vertices: number;
  meshes: number;
  textures: number;
}

export interface SceneNode {
  id: string;
  name: string;
  kind: 'group' | 'model' | 'primitive' | 'light';
  primitive?: PrimitiveKind;
  format?: string;
  assetId?: number | null;
  url?: string | null;
  transform: Transform;
  material?: MaterialSpec;
  visible: boolean;
  locked?: boolean;
  children: SceneNode[];
  animations?: NodeAnimation[];
  stats?: NodeStats;
}

export type EnvironmentPreset = 'studio' | 'sunset' | 'night';

export interface SceneDocument {
  id?: number;
  name: string;
  environment: EnvironmentPreset;
  showGrid: boolean;
  showAxes: boolean;
  camera: { position: Vec3; target: Vec3 };
  nodes: SceneNode[];
  updatedAt?: string;
}

export const PRIMITIVES: { kind: PrimitiveKind; label: string }[] = [
  { kind: 'box', label: 'Box' },
  { kind: 'sphere', label: 'Sphere' },
  { kind: 'cylinder', label: 'Cylinder' },
  { kind: 'cone', label: 'Cone' },
  { kind: 'plane', label: 'Plane' },
  { kind: 'torus', label: 'Torus' },
  { kind: 'icosahedron', label: 'Icosahedron' },
  { kind: 'capsule', label: 'Capsule' },
];

export const DEFAULT_MATERIAL: MaterialSpec = {
  name: 'Default',
  color: '#94a3b8',
  metalness: 0.1,
  roughness: 0.6,
  emissive: '#000000',
  emissiveIntensity: 0,
  opacity: 1,
  transparent: false,
  wireframe: false,
  doubleSided: false,
  flatShading: false,
};

let idCounter = 0;
export function uid(prefix = 'n'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function createPrimitiveNode(kind: PrimitiveKind, name?: string): SceneNode {
  return {
    id: uid(),
    name: name ?? kind.charAt(0).toUpperCase() + kind.slice(1),
    kind: 'primitive',
    primitive: kind,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    material: { ...DEFAULT_MATERIAL },
    visible: true,
    children: [],
  };
}

export function createGroupNode(name = 'Group'): SceneNode {
  return {
    id: uid(),
    name,
    kind: 'group',
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    visible: true,
    children: [],
  };
}

/** Build a scene node that references an uploaded asset. */
export function createModelNode(asset: Asset): SceneNode {
  const url = asset.source_url || asset.public_url || null;
  return {
    id: uid(),
    name: asset.name,
    kind: 'model',
    format: asset.extension,
    assetId: asset.id,
    url,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    material: { ...DEFAULT_MATERIAL },
    visible: true,
    children: [],
  };
}

export function cloneNode(node: SceneNode, suffix = ' copy'): SceneNode {
  return {
    ...node,
    id: uid(),
    name: `${node.name}${suffix}`,
    transform: {
      position: [...node.transform.position] as Vec3,
      rotation: [...node.transform.rotation] as Vec3,
      scale: [...node.transform.scale] as Vec3,
    },
    material: node.material ? { ...node.material } : undefined,
    animations: node.animations?.map((a) => ({ ...a, keys: a.keys.map((k) => ({ ...k, v: [...k.v] as Vec3 })) })),
    children: node.children.map((c) => cloneNode(c, '')),
  };
}

export function findNode(nodes: SceneNode[], id: string): SceneNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
  return null;
}

export function updateNode(nodes: SceneNode[], id: string, updater: (node: SceneNode) => SceneNode): SceneNode[] {
  return nodes.map((node) => {
    if (node.id === id) return updater(node);
    if (node.children.length) return { ...node, children: updateNode(node.children, id, updater) };
    return node;
  });
}

export function removeNode(nodes: SceneNode[], id: string): SceneNode[] {
  return nodes
    .filter((node) => node.id !== id)
    .map((node) => ({ ...node, children: removeNode(node.children, id) }));
}

export function insertNode(nodes: SceneNode[], parentId: string | null, node: SceneNode): SceneNode[] {
  if (!parentId) return [...nodes, node];
  return nodes.map((n) => {
    if (n.id === parentId) return { ...n, children: [...n.children, node] };
    if (n.children.length) return { ...n, children: insertNode(n.children, parentId, node) };
    return n;
  });
}

export function flattenNodes(nodes: SceneNode[], depth = 0): { node: SceneNode; depth: number }[] {
  const out: { node: SceneNode; depth: number }[] = [];
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.children.length) out.push(...flattenNodes(node.children, depth + 1));
  }
  return out;
}

export function countNodes(nodes: SceneNode[]): number {
  return nodes.reduce((sum, n) => sum + 1 + countNodes(n.children), 0);
}

/** Aggregate triangle/mesh counts for the performance panel. */
export function sceneStats(nodes: SceneNode[]): NodeStats {
  const total: NodeStats = { triangles: 0, vertices: 0, meshes: 0, textures: 0 };
  const visit = (list: SceneNode[]) => {
    for (const node of list) {
      if (node.stats) {
        total.triangles += node.stats.triangles;
        total.vertices += node.stats.vertices;
        total.meshes += node.stats.meshes;
        total.textures += node.stats.textures;
      }
      visit(node.children);
    }
  };
  visit(nodes);
  return total;
}

export function emptyDocument(name = 'Untitled scene'): SceneDocument {
  return {
    name,
    environment: 'studio',
    showGrid: true,
    showAxes: false,
    camera: { position: [4, 3, 6], target: [0, 1, 0] },
    nodes: [],
  };
}

/** Accept an uploaded .json scene description in a few common shapes. */
export function parseSceneJson(raw: unknown): { nodes: SceneNode[]; name?: string } {
  const root = (raw ?? {}) as Record<string, unknown>;
  const list = (root.nodes || root.objects || root.children || []) as unknown[];
  const build = (items: unknown[]): SceneNode[] =>
    items.map((item) => {
      // Untyped JSON input: fields are validated by the helpers below.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const obj = (item ?? {}) as Record<string, any>;
      const transform: Transform = {
        position: toVec3(obj.position ?? obj.translation ?? [0, 0, 0]),
        rotation: toVec3(obj.rotation ?? [0, 0, 0]),
        scale: toVec3(obj.scale ?? [1, 1, 1]),
      };
      return {
        id: uid(),
        name: String(obj.name ?? 'Object'),
        kind: obj.kind === 'group' ? 'group' : 'primitive',
        primitive: (obj.primitive ?? obj.shape ?? 'box') as PrimitiveKind,
        transform,
        material: { ...DEFAULT_MATERIAL, ...(obj.material || {}) },
        visible: obj.visible !== false,
        children: build(Array.isArray(obj.children) ? obj.children : []),
      } as SceneNode;
    });
  return { nodes: build(list), name: root.name ? String(root.name) : undefined };
}

export function toVec3(value: unknown): Vec3 {
  if (Array.isArray(value) && value.length >= 3) {
    return [Number(value[0]) || 0, Number(value[1]) || 0, Number(value[2]) || 0];
  }
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return [Number(o.x) || 0, Number(o.y) || 0, Number(o.z) || 0];
  }
  return [0, 0, 0];
}

/** Interpolation used by the timeline. */
export function ease(name: EasingName, t: number): number {
  switch (name) {
    case 'easeInQuad':
      return t * t;
    case 'easeOutQuad':
      return t * (2 - t);
    case 'easeInOutCubic':
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
    }
    case 'step':
      return t >= 1 ? 1 : 0;
    default:
      return t;
  }
}

export function sampleAnimation(anim: NodeAnimation, time: number): Vec3 | null {
  const keys = [...anim.keys].sort((a, b) => a.t - b.t);
  if (!keys.length) return null;
  if (time <= keys[0].t) return keys[0].v;
  if (time >= keys[keys.length - 1].t) return keys[keys.length - 1].v;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const a = keys[i];
    const b = keys[i + 1];
    if (time >= a.t && time <= b.t) {
      const span = b.t - a.t || 1;
      const k = ease(b.easing, (time - a.t) / span);
      return [
        a.v[0] + (b.v[0] - a.v[0]) * k,
        a.v[1] + (b.v[1] - a.v[1]) * k,
        a.v[2] + (b.v[2] - a.v[2]) * k,
      ] as Vec3;
    }
  }
  return keys[keys.length - 1].v;
}
