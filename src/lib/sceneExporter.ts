import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import JSZip from 'jszip';
import { toAsciiFbx } from './fbx';
import { DEFAULT_MATERIAL, type SceneDocument, type SceneNode } from './scene';

export interface EnginePreset {
  id: 'unity' | 'unreal' | 'godot' | 'roblox' | 'generic';
  label: string;
  guide: string[];
  config: Record<string, unknown>;
}

/** Import guides + preset configuration per target engine. */
export const ENGINE_PRESETS: EnginePreset[] = [
  {
    id: 'unity',
    label: 'Unity',
    guide: [
      'Create a folder under Assets/ and drag the .glb file in — Unity 2021+ imports glTF natively.',
      'Keep scale at 1 unit = 1 metre; the importer defaults to 1.0 scale factor.',
      'Materials are converted to URP/HDRP shaders automatically — check the material conversion log.',
      'For .fbx, set "Bake Axis Conversion" to off when the scene is already Y-up.',
    ],
    config: { scale: 1, upAxis: 'Y', importLights: true, materialConversion: 'Standard' },
  },
  {
    id: 'unreal',
    label: 'Unreal Engine',
    guide: [
      'Enable the glTF Importer plugin (Settings > Plugins > Importers > glTF Importer).',
      'Unreal works in centimetres — the preset keeps a 1:1 scale and applies a 100x import multiplier.',
      'Skeletal meshes require the FBX 2014 binary format; use .glb for static meshes.',
      'Textures should be PNG/TGA — convert compressed KTX2 textures before import.',
    ],
    config: { scale: 100, upAxis: 'Z', importLights: true, materialConversion: 'PBR' },
  },
  {
    id: 'godot',
    label: 'Godot',
    guide: [
      'Godot 4 imports .glb natively — drop the file into the project root.',
      'Godot uses the Y-up convention with 1 unit = 1 metre; no conversion needed.',
      'Add the imported scene as the child of your main scene to keep the transform.',
      'Use the .fbx option only if you need FBX-specific material slots.',
    ],
    config: { scale: 1, upAxis: 'Y', importLights: true, materialConversion: 'StandardMaterial3D' },
  },
  {
    id: 'roblox',
    label: 'Roblox Studio',
    guide: [
      'Roblox Studio imports .glb and .fbx through the 3D model importer in the Explorer panel.',
      'Roblox uses studs — scale the root by 0.28 for a roughly 1:1 metre look, or keep 1:1 for blocky scenes.',
      'Combine meshes per material to stay under the mesh part limit, and prefer MeshParts over unions.',
      'Textures must be 512px or smaller for Marketplace upload; the preset caps the guide at 1024px.',
    ],
    config: { scale: 0.28, upAxis: 'Y', importLights: false, materialConversion: 'Roblox' },
  },
  {
    id: 'generic',
    label: 'Generic / Blender',
    guide: [
      'Import the .glb into Blender (File > Import > glTF 2.0) or any DCC tool.',
      'Keep the exported Y-up orientation unless the target pipeline expects Z-up.',
      'The .fbx export is ASCII FBX 7.4 — some tools prefer binary FBX 2014.',
      'Textures are referenced relatively; keep the ZIP archive together when sharing.',
    ],
    config: { scale: 1, upAxis: 'Y', importLights: true, materialConversion: 'Standard' },
  },
];

/**
 * Rebuilds a Three.js scene from the portable scene document so exports can be
 * produced from any route (not only from the live editor viewport).
 */
export async function buildSceneFromDoc(doc: SceneDocument): Promise<THREE.Group> {
  const group = new THREE.Group();
  group.name = doc.name || 'Scene';
  await buildNodes(doc.nodes, group);
  return group;
}

async function buildNodes(nodes: SceneNode[], parent: THREE.Object3D): Promise<void> {
  for (const node of nodes) {
    let object: THREE.Object3D;
    if (node.kind === 'group') {
      object = new THREE.Group();
    } else if (node.kind === 'light') {
      object = new THREE.PointLight(0xffffff, 12, 40);
    } else if (node.kind === 'model') {
      object = new THREE.Group();
      await loadModel(node, object);
    } else {
      const geometry = primitiveGeometry(node.primitive ?? 'box');
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(node.material?.color ?? DEFAULT_MATERIAL.color),
        metalness: node.material?.metalness ?? 0.1,
        roughness: node.material?.roughness ?? 0.6,
        emissive: new THREE.Color(node.material?.emissive ?? '#000000'),
        emissiveIntensity: node.material?.emissiveIntensity ?? 0,
        transparent: (node.material?.opacity ?? 1) < 1,
        opacity: node.material?.opacity ?? 1,
        wireframe: node.material?.wireframe ?? false,
        side: node.material?.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
      object = new THREE.Mesh(geometry, material);
    }

    object.name = node.name;
    object.position.set(...node.transform.position);
    object.rotation.set(...node.transform.rotation);
    object.scale.set(...node.transform.scale);
    object.visible = node.visible;
    parent.add(object);
    await buildNodes(node.children, object);
  }
}

function primitiveGeometry(kind: string): THREE.BufferGeometry {
  switch (kind) {
    case 'sphere': return new THREE.SphereGeometry(0.6, 48, 32);
    case 'cylinder': return new THREE.CylinderGeometry(0.45, 0.45, 1, 40);
    case 'cone': return new THREE.ConeGeometry(0.5, 1, 40);
    case 'plane': return new THREE.PlaneGeometry(2.4, 2.4);
    case 'torus': return new THREE.TorusGeometry(0.5, 0.2, 20, 48);
    case 'icosahedron': return new THREE.IcosahedronGeometry(0.6, 1);
    case 'capsule': return new THREE.CapsuleGeometry(0.3, 0.6, 8, 20);
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

async function loadModel(node: SceneNode, target: THREE.Object3D) {
  const url = node.url;
  if (!url) return;
  const ext = (node.format || url.split('.').pop() || '').toLowerCase().split('?')[0];
  try {
    if (ext === 'glb' || ext === 'gltf') {
      const gltf = await new GLTFLoader().loadAsync(url);
      target.add(gltf.scene);
    } else if (ext === 'obj') {
      target.add(await new OBJLoader().loadAsync(url));
    } else if (ext === 'fbx') {
      const response = await fetch(url);
      const buffer = await response.arrayBuffer();
      target.add(new FBXLoader().parse(buffer, ''));
    }
  } catch (err) {
    console.error(`[export] could not load ${node.name}`, err);
  }
}

export async function exportGlbBuffer(scene: THREE.Object3D): Promise<ArrayBuffer> {
  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      scene,
      (result) => (result instanceof ArrayBuffer ? resolve(result) : reject(new Error('Unexpected export result'))),
      (error) => reject(error instanceof Error ? error : new Error('GLB export failed')),
      { binary: true, onlyVisible: true },
    );
  });
}

export function exportFbxText(scene: THREE.Object3D, name: string): string {
  return toAsciiFbx(scene, name);
}

/** Package the GLB, the engine guide and the preset config into a ZIP. */
export async function buildZip(glb: ArrayBuffer, preset: EnginePreset, sceneName: string): Promise<Blob> {
  const zip = new JSZip();
  zip.file(`${sceneName}.glb`, glb);
  zip.file('preset.json', JSON.stringify({ engine: preset.id, ...preset.config }, null, 2));
  zip.file(`IMPORT-${preset.label.toUpperCase().replace(/\s+/g, '-')}.md`, preset.guide.map((line, i) => `${i + 1}. ${line}`).join('\n'));
  zip.file('README.md', [
    `# ${sceneName}`,
    '',
    `Exported from SceneHub for ${preset.label}.`,
    '',
    ...preset.guide.map((line) => `- ${line}`),
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
