import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { ViewerEngine, type EngineCallbacks } from './viewerEngine';
import type { SceneDocument } from '../../lib/scene';

export interface SceneViewportHandle {
  focus: (nodeId: string) => void;
  frameAll: () => void;
  exportGLB: () => Promise<ArrayBuffer>;
  exportFBX: () => Promise<string>;
  screenshot: () => string;
  setGizmo: (mode: 'translate' | 'rotate' | 'scale' | null) => void;
  applyEnvironment: (preset: SceneDocument['environment']) => void;
}

interface Props extends EngineCallbacks {
  doc: SceneDocument;
  gizmo: 'translate' | 'rotate' | 'scale' | null;
  onPointerMiss?: () => void;
  className?: string;
}

/**
 * React wrapper around the imperative Three.js engine.
 */
const SceneViewport = forwardRef<SceneViewportHandle, Props>(function SceneViewport(
  { doc, gizmo, onSelect, onProgress, onStats, onTransform, onLoaded, className = '' },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<ViewerEngine | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new ViewerEngine(canvas, { onSelect, onProgress, onStats, onTransform, onLoaded });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the engine in sync with the document without recreating it.
  useEffect(() => {
    engineRef.current?.sync(doc);
  }, [doc]);

  useEffect(() => {
    engineRef.current?.setGizmo(gizmo);
  }, [gizmo]);

  useEffect(() => {
    engineRef.current?.applyEnvironment(doc.environment);
  }, [doc.environment]);

  useImperativeHandle(
    ref,
    () => ({
      focus: (nodeId) => engineRef.current?.focus(nodeId),
      frameAll: () => engineRef.current?.frameAll(),
      exportGLB: () => engineRef.current?.exportGLB() ?? Promise.reject(new Error('Viewer not ready')),
      exportFBX: () => engineRef.current?.exportFBX() ?? Promise.reject(new Error('Viewer not ready')),
      screenshot: () => engineRef.current?.screenshot() ?? '',
      setGizmo: (mode) => engineRef.current?.setGizmo(mode),
      applyEnvironment: (preset) => engineRef.current?.applyEnvironment(preset),
    }),
    [],
  );

  return (
    <div className={`relative h-full w-full overflow-hidden bg-slate-950 ${className}`}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        aria-label="3D scene viewport"
        role="img"
      />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(99,102,241,0.08),transparent_60%)]" />
    </div>
  );
});

export default SceneViewport;
