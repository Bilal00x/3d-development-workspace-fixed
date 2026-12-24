import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { toAsciiFbx } from '../../lib/fbx';
import {
  DEFAULT_MATERIAL,
  sampleAnimation,
  type EnvironmentPreset,
  type SceneDocument,
  type SceneNode,
  type Transform,
} from '../../lib/scene';

export interface PerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
}

export interface EngineCallbacks {
  onSelect?: (nodeId: string | null) => void;
  onProgress?: (info: { label: string; percent: number }) => void;
  onStats?: (stats: PerfStats) => void;
  onTransform?: (nodeId: string, transform: Transform) => void;
  onLoaded?: (nodeId: string, stats: { triangles: number; vertices: number; meshes: number; textures: number }) => void;
}

const ENVIRONMENT_PRESETS: Record<
  EnvironmentPreset,
  {
    background: number;
    fog: number | null;
    hemi: { sky: number; ground: number; intensity: number };
    key: { color: number; intensity: number; position: [number, number, number] };
    fill: { color: number; intensity: number; position: [number, number, number] };
    rim: { color: number; intensity: number; position: [number, number, number] };
    gridCenter: number;
    gridLine: number;
  }
> = {
  studio: {
    background: 0x0b1220,
    fog: null,
    hemi: { sky: 0xffffff, ground: 0x1f2937, intensity: 1.1 },
    key: { color: 0xffffff, intensity: 2.4, position: [6, 9, 6] },
    fill: { color: 0x93c5fd, intensity: 0.7, position: [-6, 4, -4] },
    rim: { color: 0xf0abfc, intensity: 0.9, position: [0, 5, -8] },
    gridCenter: 0x475569,
    gridLine: 0x1e293b,
  },
  sunset: {
    background: 0x2a1738,
    fog: 0x2a1738,
    hemi: { sky: 0xffc08a, ground: 0x2b1b3a, intensity: 0.9 },
    key: { color: 0xff9a5c, intensity: 3.1, position: [-8, 5, -6] },
    fill: { color: 0x7c3aed, intensity: 1.1, position: [7, 3, 5] },
    rim: { color: 0xffd166, intensity: 1.4, position: [0, 8, 4] },
    gridCenter: 0x7c3f5a,
    gridLine: 0x3b2140,
  },
  night: {
    background: 0x05070f,
    fog: 0x05070f,
    hemi: { sky: 0x93c5fd, ground: 0x0b1220, intensity: 0.45 },
    key: { color: 0xa5c8ff, intensity: 1.1, position: [4, 7, 5] },
    fill: { color: 0x38bdf8, intensity: 0.8, position: [-5, 2, -5] },
    rim: { color: 0xc084fc, intensity: 0.7, position: [0, 4, -7] },
    gridCenter: 0x1e3a5f,
    gridLine: 0x101c33,
  },
};

const MATERIAL_KEYS = ['color', 'emissive'] as const;

/**
 * The imperative Three.js layer behind the scene editor.
 *
 * It owns the renderer, camera, controls, lighting presets, the object graph
 * and the loaders; React only pushes documents in and reads stats out.
 */
export class ViewerEngine {
  private canvas: HTMLCanvasElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private gizmo!: TransformControls;
  private gizmoHelper!: THREE.Object3D;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private root = new THREE.Group();
  private objects = new Map<string, THREE.Object3D>();
  private parents = new Map<string, string | null>();
  private loading = new Set<string>();
  private grid!: THREE.Group;
  private axes!: THREE.AxesHelper;
  private shadowPlane!: THREE.Mesh;
  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private selectionBox?: THREE.BoxHelper;
  private disposed = false;
  private raf = 0;
  private resizeObserver?: ResizeObserver;
  private lastTime = performance.now();
  private fpsAccumulator = 0;
  private fpsFrames = 0;
  private fps = 60;
  private statsTimer = 0;
  private envMap: THREE.Texture | null = null;
  private doc: SceneDocument | null = null;
  private selected: string | null = null;
  private gizmoMode: 'translate' | 'rotate' | 'scale' | null = null;
  private gltfLoader = new GLTFLoader();
  private objLoader = new OBJLoader();
  private fbxLoader = new FBXLoader();
  private animatedTime = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.init();
  }

  private init() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.add(this.root);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 4000);
    this.camera.position.set(4, 3, 6);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    // Lighting rig
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x1f2937, 1.1);
    this.scene.add(this.hemi);
    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    this.keyLight.position.set(6, 9, 6);
    this.scene.add(this.keyLight);
    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.7);
    this.fillLight.position.set(-6, 4, -4);
    this.scene.add(this.fillLight);
    this.rimLight = new THREE.DirectionalLight(0xf0abfc, 0.9);
    this.rimLight.position.set(0, 5, -8);
    this.scene.add(this.rimLight);

    // Image based lighting for PBR materials
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    this.scene.environment = this.envMap;
    room.dispose?.();
    pmrem.dispose();

    // Grid + axes + shadow catcher
    this.grid = new THREE.Group();
    const helper = new THREE.GridHelper(40, 40, 0x475569, 0x1e293b);
    this.grid.add(helper);
    this.axes = new THREE.AxesHelper(2.5);
    this.grid.add(this.axes);
    this.shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ opacity: 0.35 }),
    );
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.receiveShadow = true;
    this.shadowPlane.position.y = -0.001;
    this.grid.add(this.shadowPlane);
    this.scene.add(this.grid);

    // Transform gizmo
    this.gizmo = new TransformControls(this.camera, this.canvas);
    this.gizmo.size = 0.9;
    this.gizmo.addEventListener('dragging-changed', (event) => {
      this.controls.enabled = !(event as unknown as { value: boolean }).value;
    });
    this.gizmo.addEventListener('objectChange', () => {
      const obj = this.gizmo.object;
      if (!obj) return;
      const nodeId = obj.userData.nodeId as string | undefined;
      if (!nodeId) return;
      this.callbacks.onTransform?.(nodeId, {
        position: [obj.position.x, obj.position.y, obj.position.z],
        rotation: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
        scale: [obj.scale.x, obj.scale.y, obj.scale.z],
      });
    });
    this.gizmoHelper = (this.gizmo as unknown as { getHelper(): THREE.Object3D }).getHelper();
    this.gizmoHelper.visible = false;
    this.scene.add(this.gizmoHelper);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);

    this.loop();
  }

  /* ----------------------------- lifecycle ------------------------ */

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const delta = (now - this.lastTime) / 1000;
    this.lastTime = now;
    this.controls.update();
    if (this.selectionBox && this.selected) {
      const obj = this.objects.get(this.selected);
      if (obj) this.selectionBox.setFromObject(obj);
    }
    this.fpsAccumulator += delta;
    this.fpsFrames += 1;
    if (this.fpsAccumulator >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccumulator);
      this.fpsAccumulator = 0;
      this.fpsFrames = 0;
    }
    this.statsTimer += delta;
    if (this.statsTimer >= 0.5) {
      this.statsTimer = 0;
      this.emitStats();
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.objects.forEach((obj) => this.disposeObject(obj));
    this.objects.clear();
    this.controls.dispose();
    this.gizmo.dispose?.();
    this.envMap?.dispose();
    this.renderer.dispose();
  }

  private disposeObject(obj: THREE.Object3D) {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose?.();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose?.());
        else mat?.dispose?.();
      }
    });
    obj.parent?.remove(obj);
  }

  private resize() {
    const parent = this.canvas.parentElement;
    const width = Math.max(1, parent?.clientWidth ?? this.canvas.clientWidth);
    const height = Math.max(1, parent?.clientHeight ?? this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /* --------------------------- interaction ------------------------ */

  private handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.root.children, true);
    const hit = hits.find((h) => h.object.userData?.nodeId);
    this.callbacks.onSelect?.(hit?.object.userData.nodeId ?? null);
  };

  private handlePointerMove = () => {
    // Hover feedback is intentionally lightweight: the selection box handles
    // the visual affordance, so no raycast on every move.
  };

  /* ----------------------------- document ------------------------- */

  sync(doc: SceneDocument) {
    this.doc = doc;
    this.applyEnvironment(doc.environment);
    this.grid.visible = doc.showGrid;
    this.axes.visible = doc.showAxes;

    const wanted = new Map<string, SceneNode>();
    const collect = (nodes: SceneNode[]) => {
      nodes.forEach((node) => {
        wanted.set(node.id, node);
        collect(node.children);
      });
    };
    collect(doc.nodes);

    for (const [id, obj] of [...this.objects.entries()]) {
      if (!wanted.has(id)) {
        this.disposeObject(obj);
        this.objects.delete(id);
        this.parents.delete(id);
      }
    }

    const attach = (nodes: SceneNode[], parentObj: THREE.Object3D, parentId: string | null) => {
      nodes.forEach((node) => {
        let obj = this.objects.get(node.id);
        if (!obj) {
          obj = this.createObject(node);
          this.objects.set(node.id, obj);
          parentObj.add(obj);
          this.parents.set(node.id, parentId);
          if (node.kind === 'model') void this.loadModel(node, obj);
        } else if (this.parents.get(node.id) !== parentId) {
          parentObj.add(obj);
          this.parents.set(node.id, parentId);
        }
        this.applyNode(node, obj);
        if (node.children.length) attach(node.children, obj, node.id);
      });
    };
    attach(doc.nodes, this.root, null);

    if (this.selected && !this.objects.has(this.selected)) this.setSelection(null);
  }

  private createObject(node: SceneNode): THREE.Object3D {
    if (node.kind === 'group') {
      const group = new THREE.Group();
      group.userData.nodeId = node.id;
      return group;
    }
    if (node.kind === 'light') {
      const light = new THREE.PointLight(0xffffff, 12, 40);
      light.userData.nodeId = node.id;
      return light;
    }
    if (node.kind === 'model') {
      const group = new THREE.Group();
      group.userData.nodeId = node.id;
      return group;
    }
    const geometry = this.primitiveGeometry(node.primitive ?? 'box');
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(node.material?.color ?? DEFAULT_MATERIAL.color),
      metalness: node.material?.metalness ?? 0.1,
      roughness: node.material?.roughness ?? 0.6,
      emissive: new THREE.Color(node.material?.emissive ?? '#000000'),
      emissiveIntensity: node.material?.emissiveIntensity ?? 0,
      transparent: (node.material?.opacity ?? 1) < 1,
      opacity: node.material?.opacity ?? 1,
      side: node.material?.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      flatShading: node.material?.flatShading ?? false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.nodeId = node.id;
    return mesh;
  }

  private primitiveGeometry(kind: string): THREE.BufferGeometry {
    switch (kind) {
      case 'sphere':
        return new THREE.SphereGeometry(0.6, 48, 32);
      case 'cylinder':
        return new THREE.CylinderGeometry(0.45, 0.45, 1, 40);
      case 'cone':
        return new THREE.ConeGeometry(0.5, 1, 40);
      case 'plane':
        return new THREE.PlaneGeometry(2.4, 2.4);
      case 'torus':
        return new THREE.TorusGeometry(0.5, 0.2, 20, 48);
      case 'icosahedron':
        return new THREE.IcosahedronGeometry(0.6, 1);
      case 'capsule':
        return new THREE.CapsuleGeometry(0.3, 0.6, 8, 20);
      default:
        return new THREE.BoxGeometry(1, 1, 1);
    }
  }

  private applyNode(node: SceneNode, obj: THREE.Object3D) {
    obj.name = node.name;
    obj.position.set(...node.transform.position);
    obj.rotation.set(...node.transform.rotation);
    obj.scale.set(...node.transform.scale);
    obj.visible = node.visible;
    obj.userData.nodeId = node.id;

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && node.material) {
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.color.set(node.material.color);
      material.metalness = node.material.metalness;
      material.roughness = node.material.roughness;
      material.emissive.set(node.material.emissive);
      material.emissiveIntensity = node.material.emissiveIntensity;
      material.opacity = node.material.opacity;
      material.transparent = node.material.opacity < 1;
      material.wireframe = node.material.wireframe;
      material.side = node.material.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
      material.flatShading = node.material.flatShading;
      material.needsUpdate = true;
    }
  }

  /* ---------------------------- model load ------------------------ */

  private async loadModel(node: SceneNode, obj: THREE.Object3D) {
    const url = node.url;
    if (!url || this.loading.has(node.id)) return;
    this.loading.add(node.id);
    const ext = (node.format || url.split('.').pop() || '').toLowerCase().split('?')[0];
    this.callbacks.onProgress?.({ label: `Loading ${node.name}`, percent: 0 });

    try {
      let loaded: THREE.Object3D | null = null;
      if (ext === 'glb' || ext === 'gltf') {
        const gltf = await this.gltfLoader.loadAsync(url, (event) => {
          const total = event.total || 0;
          const percent = total ? Math.round((event.loaded / total) * 100) : 40;
          this.callbacks.onProgress?.({ label: `Loading ${node.name}`, percent });
        });
        loaded = gltf.scene;
      } else if (ext === 'obj') {
        loaded = await this.objLoader.loadAsync(url);
      } else if (ext === 'fbx') {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const buffer = await response.arrayBuffer();
        loaded = this.fbxLoader.parse(buffer, '');
      } else {
        throw new Error(`Unsupported model format ".${ext}"`);
      }

      if (!loaded) throw new Error('Empty model');
      loaded.traverse((child) => {
        child.userData.nodeId = node.id;
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      });
      obj.add(loaded);
      const stats = this.computeStats(loaded);
      this.callbacks.onLoaded?.(node.id, stats);
      this.callbacks.onProgress?.({ label: `Loaded ${node.name}`, percent: 100 });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.callbacks.onProgress?.({ label: `Failed to load ${node.name}`, percent: 100 });
      console.error(`[viewer] failed to load ${node.name}:`, message);
      this.callbacks.onSelect?.(node.id);
      obj.userData.loadError = message;
    } finally {
      this.loading.delete(node.id);
    }
  }

  private computeStats(root: THREE.Object3D) {
    let triangles = 0;
    let vertices = 0;
    let meshes = 0;
    const textures = new Set<THREE.Texture>();
    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshes += 1;
      const geometry = mesh.geometry as THREE.BufferGeometry;
      const position = geometry.getAttribute('position');
      if (position) {
        vertices += position.count;
        const index = geometry.getIndex();
        triangles += index ? index.count / 3 : position.count / 3;
      }
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((m) => {
        if (!m) return;
        Object.values(m as unknown as Record<string, unknown>).forEach((value) => {
          if (value instanceof THREE.Texture) textures.add(value);
        });
      });
    });
    return {
      triangles: Math.round(triangles),
      vertices,
      meshes,
      textures: textures.size,
    };
  }

  /* ----------------------------- lighting ------------------------- */

  applyEnvironment(preset: EnvironmentPreset) {
    const p = ENVIRONMENT_PRESETS[preset] ?? ENVIRONMENT_PRESETS.studio;
    this.scene.background = new THREE.Color(p.background);
    if (p.fog !== null) {
      this.scene.fog = new THREE.Fog(p.fog, 18, 70);
    } else {
      this.scene.fog = null;
    }
    this.hemi.color.setHex(p.hemi.sky);
    this.hemi.groundColor.setHex(p.hemi.ground);
    this.hemi.intensity = p.hemi.intensity;
    this.keyLight.color.setHex(p.key.color);
    this.keyLight.intensity = p.key.intensity;
    this.keyLight.position.set(...p.key.position);
    this.fillLight.color.setHex(p.fill.color);
    this.fillLight.intensity = p.fill.intensity;
    this.fillLight.position.set(...p.fill.position);
    this.rimLight.color.setHex(p.rim.color);
    this.rimLight.intensity = p.rim.intensity;
    this.rimLight.position.set(...p.rim.position);

    const gridHelper = this.grid.children.find((c) => c instanceof THREE.GridHelper) as THREE.GridHelper | undefined;
    if (gridHelper) {
      gridHelper.material.color.setHex(p.gridLine);
      (gridHelper.material as THREE.Material).opacity = 0.9;
      (gridHelper.material as THREE.Material).transparent = true;
    }
    const centerMaterial = gridHelper?.material as THREE.Material & { color?: THREE.Color };
    if (centerMaterial?.color) centerMaterial.color.setHex(p.gridCenter);
  }

  setGridVisible(visible: boolean) {
    this.grid.visible = visible;
  }

  setAxesVisible(visible: boolean) {
    this.axes.visible = visible;
  }

  /* ---------------------------- selection ------------------------- */

  setSelection(nodeId: string | null) {
    this.selected = nodeId;
    const obj = nodeId ? this.objects.get(nodeId) : undefined;
    if (!obj) {
      if (this.selectionBox) {
        this.scene.remove(this.selectionBox);
        this.selectionBox.geometry.dispose();
        this.selectionBox = undefined;
      }
      this.gizmo.detach();
      this.gizmoHelper.visible = false;
      return;
    }
    if (!this.selectionBox) {
      this.selectionBox = new THREE.BoxHelper(obj, new THREE.Color('#6366f1'));
      this.scene.add(this.selectionBox);
    } else {
      this.selectionBox.setFromObject(obj);
    }
    this.selectionBox.visible = true;
    this.gizmo.attach(obj);
    this.gizmoHelper.visible = this.gizmoMode !== null;
  }

  setGizmo(mode: 'translate' | 'rotate' | 'scale' | null) {
    this.gizmoMode = mode;
    if (mode) {
      this.gizmo.setMode(mode);
      this.gizmoHelper.visible = !!this.selected;
    } else {
      this.gizmoHelper.visible = false;
    }
  }

  focus(nodeId: string) {
    const obj = this.objects.get(nodeId);
    if (!obj) return;
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(0.6, size.length() / 2);
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center.clone().add(dir.multiplyScalar(radius * 2.6)));
    this.camera.near = Math.max(0.01, radius / 100);
    this.camera.far = radius * 100;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  frameAll() {
    const box = new THREE.Box3().setFromObject(this.root);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(2, box.getSize(new THREE.Vector3()).length() / 2);
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center.clone().add(dir.multiplyScalar(radius * 2.2)));
    this.controls.update();
  }

  /* ---------------------------- timeline -------------------------- */

  /** Preview an animated pose at `time` seconds without changing the document. */
  setAnimationTime(time: number) {
    this.animatedTime = time;
    if (!this.doc) return;
    const apply = (nodes: SceneNode[]) => {
      nodes.forEach((node) => {
        const obj = this.objects.get(node.id);
        if (obj && node.animations?.length) {
          for (const anim of node.animations) {
            const value = sampleAnimation(anim, time);
            if (!value) continue;
            if (anim.property === 'position') obj.position.set(...value);
            if (anim.property === 'rotation') obj.rotation.set(...value);
            if (anim.property === 'scale') obj.scale.set(...value);
          }
        }
        apply(node.children);
      });
    };
    apply(this.doc.nodes);
  }

  /* ------------------------------ export -------------------------- */

  private exportRoot(): THREE.Group {
    const group = new THREE.Group();
    group.name = this.doc?.name ?? 'Scene';
    this.root.children.forEach((child) => {
      const clone = child.clone(true);
      clone.position.copy(child.position);
      clone.rotation.copy(child.rotation);
      clone.scale.copy(child.scale);
      group.add(clone);
    });
    return group;
  }

  async exportGLB(): Promise<ArrayBuffer> {
    const exporter = new GLTFExporter();
    const root = this.exportRoot();
    return new Promise((resolve, reject) => {
      exporter.parse(
        root,
        (result) => {
          if (result instanceof ArrayBuffer) resolve(result);
          else reject(new Error('Unexpected GLTF export result'));
        },
        (error) => reject(error instanceof Error ? error : new Error('GLB export failed')),
        { binary: true, onlyVisible: true },
      );
    });
  }

  async exportFBX(): Promise<string> {
    return toAsciiFbx(this.exportRoot(), this.doc?.name ?? 'Scene');
  }

  screenshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }

  private emitStats() {
    const info = this.renderer.info;
    this.callbacks.onStats?.({
      fps: this.fps,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
    });
  }
}

export { MATERIAL_KEYS };
