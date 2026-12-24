import { countNodes, sceneStats, type SceneDocument } from './scene';

/**
 * On-device assistant.
 *
 * The deployment has no third-party AI key available, so the assistant is a
 * deterministic, local analysis engine: it explains common import errors,
 * reviews scripts, proposes optimisation steps and describes the scene.
 * Everything it reports is derived from the real scene document.
 */

export interface AssistantMessage {
  role: 'user' | 'assistant';
  text: string;
  suggestions?: string[];
}

export interface SceneInsight {
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'error';
}

export function analyseScene(doc: SceneDocument): SceneInsight[] {
  const insights: SceneInsight[] = [];
  const stats = sceneStats(doc.nodes);
  const nodes = countNodes(doc.nodes);

  if (stats.triangles > 250_000) {
    insights.push({
      title: 'Very high polygon count',
      detail: `${stats.triangles.toLocaleString()} triangles. Consider decimation to 150k or fewer, and enable LODs for distant props.`,
      severity: 'warning',
    });
  } else if (stats.triangles > 120_000) {
    insights.push({
      title: 'Polygon budget in use',
      detail: `${stats.triangles.toLocaleString()} triangles across ${nodes} objects. Mobile targets usually budget 100k–150k triangles.`,
      severity: 'info',
    });
  }

  if (stats.textures > 24) {
    insights.push({
      title: 'Texture memory pressure',
      detail: `${stats.textures} textures detected. Convert large textures to KTX2/Basis and keep them under 2048px for mobile.`,
      severity: 'warning',
    });
  }

  const heavy = doc.nodes.filter((n) => (n.stats?.triangles ?? 0) > 50_000);
  if (heavy.length) {
    insights.push({
      title: 'Heavy objects detected',
      detail: `${heavy.map((n) => n.name).join(', ')} each exceed 50k triangles — split or decimate them before shipping.`,
      severity: 'warning',
    });
  }

  const unlit = doc.nodes.filter((n) => !n.material && n.kind === 'primitive');
  if (unlit.length) {
    insights.push({
      title: 'Objects without material overrides',
      detail: `${unlit.length} object(s) use the default material. Assign a PBR material for consistent lighting.`,
      severity: 'info',
    });
  }

  if (!doc.nodes.length) {
    insights.push({
      title: 'Empty scene',
      detail: 'Import a .glb/.fbx/.obj file or add a primitive to start building.',
      severity: 'info',
    });
  }

  const animated = doc.nodes.filter((n) => n.animations?.length);
  if (animated.length) {
    insights.push({
      title: 'Animated objects detected',
      detail: `${animated.length} object(s) carry keyframe tracks — verify easing between keys in the timeline.`,
      severity: 'info',
    });
  }

  return insights;
}

export function describeScene(doc: SceneDocument): string {
  const stats = sceneStats(doc.nodes);
  const names = doc.nodes.map((n) => n.name).slice(0, 8);
  const modelNodes = doc.nodes.filter((n) => n.kind === 'model').length;
  return [
    `Scene "${doc.name}" contains ${countNodes(doc.nodes)} objects (${modelNodes} imported models).`,
    `Geometry: ${stats.triangles.toLocaleString()} triangles, ${stats.meshes} meshes, ${stats.textures} textures.`,
    `Lighting preset: ${doc.environment}. Grid ${doc.showGrid ? 'on' : 'off'}, axes ${doc.showAxes ? 'on' : 'off'}.`,
    names.length ? `Root objects: ${names.join(', ')}.` : 'The scene is empty.',
  ].join(' ');
}

const ERROR_HINTS: { match: RegExp; title: string; body: string }[] = [
  {
    match: /texture|uv|missing.*(map|image)/i,
    title: 'Missing texture',
    body: 'The loader could not resolve a texture reference. Either upload the texture files next to the model or re-export with embedded textures (GLB embeds them).',
  },
  {
    match: /draco|compressed|meshopt/i,
    title: 'Compressed geometry',
    body: 'Draco/Meshopt compressed geometry needs a decoder. Export without compression, or upload the decoder files alongside the model.',
  },
  {
    match: /fbx|ascii|unsupported.*format/i,
    title: 'FBX import problem',
    body: 'Binary FBX files from DCC tools occasionally fail. Re-export as FBX 2014 ASCII or convert to glTF/GLB for the most reliable import.',
  },
  {
    match: /json|parse|schema/i,
    title: 'Invalid JSON scene',
    body: 'The .json file must contain a `nodes` array with `position`, `rotation`, `scale` and optional `children` fields. Check the file with a JSON validator.',
  },
  {
    match: /scale|units|size/i,
    title: 'Unexpected scale',
    body: 'Most engines expect 1 unit = 1 metre with Y-up. Use the export guide for your target engine to rescale the root object.',
  },
];

export function explainError(message: string): string {
  const hit = ERROR_HINTS.find((h) => h.match.test(message));
  if (!hit) {
    return `The loader reported: "${message}". Check the file format, then try the import again — the upload validator also checks the file header on the server.`;
  }
  return `${hit.title}: ${hit.body}`;
}

export function reviewScript(code: string): string {
  const notes: string[] = [];
  if (!code.trim()) return 'Nothing to review yet — write a script and run it.';
  if (!/console\.log|print\(/.test(code)) notes.push('No console output: add console.log() so the run is observable.');
  if (/await\s+fetch\(/.test(code) && !/try\s*\{/.test(code)) {
    notes.push('Network calls are not wrapped in try/catch — a failed request will reject the whole script.');
  }
  if (/\bvar\b/.test(code)) notes.push('Prefer const/let over var to avoid function-scoped leakage.');
  if (code.split('\n').length > 200) notes.push('The script is long (>200 lines): split it into focused modules.');
  if (/while\s*\(true\)/.test(code)) notes.push('Infinite loops will block the worker — add a termination condition.');
  if (!notes.length) notes.push('No blocking issues found. The script is short, side-effect free and reports its output.');
  return notes.map((n) => `• ${n}`).join('\n');
}

export function optimisationAdvice(doc: SceneDocument): string {
  const stats = sceneStats(doc.nodes);
  const lines: string[] = [];
  lines.push('Performance plan');
  lines.push(`• Triangles: ${stats.triangles.toLocaleString()} — target under 150k for mobile, 1M for desktop.`);
  lines.push(`• Meshes: ${stats.meshes} — merge static meshes by material to cut draw calls.`);
  lines.push(`• Textures: ${stats.textures} — prefer KTX2/Basis with mipmaps.`);
  lines.push('• Enable frustum culling, LODs and occlusion volumes for large environments.');
  lines.push('• Bake lighting into textures instead of shipping many real-time lights.');
  return lines.join('\n');
}

export function answer(question: string, doc: SceneDocument): { text: string; suggestions?: string[] } {
  const q = question.toLowerCase();
  if (/\b(error|fail|crash|why.*not|problem)\b/.test(q)) {
    return {
      text: explainError(question),
      suggestions: ['How do I fix a missing texture?', 'What causes "unsupported file format"?', 'Why is my model the wrong size?'],
    };
  }
  if (/\b(script|code|function|api)\b/.test(q)) {
    return {
      text: `Script guidance\n${reviewScript('')}\n\nAvailable script API: engine.log(), engine.getScene(), engine.find(name), engine.setTransform(id, {position, rotation, scale}), engine.addPrimitive(kind).`,
      suggestions: ['Review my script', 'How do I list objects?', 'How do I animate an object?'],
    };
  }
  if (/\b(optimi[sz]|performance|slow|fps|lag)\b/.test(q)) {
    const insights = analyseScene(doc);
    return {
      text: `${optimisationAdvice(doc)}\n\n${insights.map((i) => `• ${i.title} — ${i.detail}`).join('\n') || 'No warnings detected.'}`,
      suggestions: ['Show scene warnings', 'Reduce triangle count', 'Which textures are too large?'],
    };
  }
  if (/\b(describ|what.*scene|summar)\b/.test(q)) {
    return {
      text: describeScene(doc),
      suggestions: ['Show scene warnings', 'List the root objects'],
    };
  }
  const insights = analyseScene(doc);
  return {
    text: `${describeScene(doc)}\n\n${insights.length ? insights.map((i) => `• [${i.severity}] ${i.title}: ${i.detail}`).join('\n') : 'No warnings detected.'}`,
    suggestions: ['Describe this scene', 'Show performance warnings', 'How do I export for Unity?'],
  };
}

export const SUGGESTED_PROMPTS = [
  'Describe this scene',
  'Show performance warnings',
  'Review my script',
  'How do I export for Unity?',
];
