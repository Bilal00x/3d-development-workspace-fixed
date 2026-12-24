import { useState } from 'react';
import { Play, Terminal, Trash2 } from 'lucide-react';
import CodeEditor from '../components/script/CodeEditor';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Primitives';
import { useScene } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { runScript } from '../lib/scriptRunner';
import { createPrimitiveNode, updateNode, type SceneNode } from '../lib/scene';

const SNIPPETS: { label: string; code: string }[] = [
  {
    label: 'List objects',
    code: `engine.log('objects:', engine.getScene().children.length);\nengine.getScene().children.forEach((n) => engine.log('-', n.name));`,
  },
  {
    label: 'Move everything up',
    code: `engine.getScene().children.forEach((n) => {\n  engine.setTransform(n.id, { position: [n.transform.position[0], n.transform.position[1] + 1, n.transform.position[2]] });\n});`,
  },
  {
    label: 'Add a sphere',
    code: `engine.addPrimitive('sphere', 'ScriptedSphere');\nengine.log('added sphere');`,
  },
];

export default function ScriptsPage() {
  const { t } = usePrefs();
  const toast = useToast();
  const { doc, setDoc } = useScene();
  const [code, setCode] = useState(SNIPPETS[0].code);
  const [logs, setLogs] = useState<string[]>(['Ready. Press "Run script" to execute in a sandboxed worker.']);
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    const snapshot = {
      name: doc.name,
      children: doc.nodes.map((node) => ({
        id: node.id,
        name: node.name,
        kind: node.kind,
        transform: node.transform,
      })),
    };
    const result = await runScript(code, snapshot);
    setLogs([...result.logs, ...(result.error ? [`✗ ${result.error}`] : [])]);

    if (result.actions.length) {
      setDoc((current) => {
        let next = current;
        result.actions.forEach((action) => {
          if (action.type === 'setTransform') {
            next = {
              ...next,
              nodes: updateNode(next.nodes, action.id, (node: SceneNode) => ({
                ...node,
                transform: {
                  position: (action.transform.position as [number, number, number]) ?? node.transform.position,
                  rotation: (action.transform.rotation as [number, number, number]) ?? node.transform.rotation,
                  scale: (action.transform.scale as [number, number, number]) ?? node.transform.scale,
                },
              })),
            };
          }
          if (action.type === 'addPrimitive') {
            const node = createPrimitiveNode(action.kind as never, action.name);
            next = { ...next, nodes: [...next.nodes, node] };
          }
          if (action.type === 'rename') {
            next = {
              ...next,
              nodes: updateNode(next.nodes, action.id, (node: SceneNode) => ({ ...node, name: action.name })),
            };
          }
        });
        return next;
      });
      toast.success(`${result.actions.length} scene action(s) applied`);
    }
    setRunning(false);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold text-slate-50">{t('scripts.title')}</h1>
          <Button size="sm" className="ms-auto" loading={running} onClick={run} icon={<Play className="h-3.5 w-3.5" aria-hidden />}>
            {t('scripts.run')}
          </Button>
        </div>
        <CodeEditor value={code} onChange={setCode} />

        <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/70 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <Terminal className="h-3.5 w-3.5" aria-hidden /> {t('scripts.console')}
            </p>
            <button type="button" onClick={() => setLogs([])} className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-200 focus-ring">
              <Trash2 className="h-3 w-3" aria-hidden /> {t('scripts.clear')}
            </button>
          </div>
          <ul className="max-h-48 space-y-1 overflow-y-auto font-mono text-[11px] text-slate-400">
            {logs.length === 0 && <li className="text-slate-600">—</li>}
            {logs.map((line, index) => (
              <li key={index} className={line.startsWith('✗') ? 'text-rose-400' : 'text-slate-400'}>{line}</li>
            ))}
          </ul>
        </div>
      </Card>

      <Card className="h-fit p-4">
        <h2 className="text-sm font-semibold text-slate-100">{t('scripts.examples')}</h2>
        <ul className="mt-2 space-y-1.5">
          {SNIPPETS.map((snippet) => (
            <li key={snippet.label}>
              <button
                type="button"
                onClick={() => setCode(snippet.code)}
                className="w-full rounded-lg border border-white/10 bg-slate-950/50 px-3 py-2 text-start text-xs text-slate-300 transition hover:border-indigo-400/50 focus-ring"
              >
                {snippet.label}
              </button>
            </li>
          ))}
        </ul>
        <h2 className="mt-5 text-sm font-semibold text-slate-100">API</h2>
        <ul className="mt-2 space-y-1 font-mono text-[11px] text-slate-500">
          <li>engine.log(...args)</li>
          <li>engine.getScene()</li>
          <li>engine.find(name)</li>
          <li>engine.setTransform(id, {'{'} position {'}'})</li>
          <li>engine.addPrimitive(kind)</li>
        </ul>
        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Scripts run inside a sandboxed Web Worker: no DOM access, no network access and an 8 second timeout.
        </p>
      </Card>
    </div>
  );
}
