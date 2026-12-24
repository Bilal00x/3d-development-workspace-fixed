import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { MaterialSpec } from '../../lib/scene';

interface Props {
  material: MaterialSpec;
  onChange: (patch: Partial<MaterialSpec>) => void;
}

/**
 * Standalone PBR preview: an IBL-lit sphere showing the edited material.
 */
export default function MaterialPreview({ material, onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const matRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0.4, 3.4);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose?.();

    const geo = new THREE.SphereGeometry(1, 64, 48);
    const mat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.1, roughness: 0.6 });
    const sphere = new THREE.Mesh(geo, mat);
    scene.add(sphere);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.6, 48),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.15;
    scene.add(floor);

    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(3, 4, 3);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x93c5fd, 1.1);
    rim.position.set(-3, 2, -2);
    scene.add(rim);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    matRef.current = mat;

    let raf = 0;
    const resize = () => {
      const parent = canvas.parentElement;
      const w = Math.max(1, parent?.clientWidth ?? 200);
      const h = Math.max(1, parent?.clientHeight ?? 160);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement ?? canvas);

    const tick = () => {
      raf = requestAnimationFrame(tick);
      sphere.rotation.y += 0.005;
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      geo.dispose();
      mat.dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const mat = matRef.current;
    if (!mat) return;
    mat.color.set(material.color);
    mat.metalness = material.metalness;
    mat.roughness = material.roughness;
    mat.emissive.set(material.emissive);
    mat.emissiveIntensity = material.emissiveIntensity;
    mat.opacity = material.opacity;
    mat.transparent = material.opacity < 1;
    mat.wireframe = material.wireframe;
    mat.flatShading = material.flatShading;
    mat.side = material.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    mat.needsUpdate = true;
  }, [material]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onColor = (e: Event) => {
      const input = e.target as HTMLInputElement;
      onChange({ color: input.value });
    };
    canvas.addEventListener('input', onColor);
    return () => canvas.removeEventListener('input', onColor);
  }, [onChange]);

  return (
    <div className="relative h-40 w-full overflow-hidden rounded-xl border border-white/10 bg-slate-950/60">
      <canvas ref={canvasRef} className="h-full w-full" aria-label="Material preview" />
    </div>
  );
}
