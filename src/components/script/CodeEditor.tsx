import { useEffect, useRef, useState } from 'react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  language?: 'javascript' | 'json';
  height?: number;
}

/**
 * Monaco editor, loaded on demand (code splitting) with a plain textarea
 * fallback if the bundle cannot be fetched.
 */
export default function CodeEditor({ value, onChange, language = 'javascript', height = 380 }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<{ getValue: () => string; dispose: () => void } | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let disposed = false;
    (async () => {
      try {
        const monaco = await import('monaco-editor/esm/vs/editor/editor.api');
        if (!disposed && monaco) {
          await import('monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution');
          await import('monaco-editor/esm/vs/language/json/monaco.contribution');
          if (disposed || !containerRef.current) return;
          const editor = monaco.editor.create(containerRef.current, {
            value,
            language,
            theme: 'vs-dark',
            fontSize: 13,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 2,
            padding: { top: 12, bottom: 12 },
            fontFamily: "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace",
          });
          editor.onDidChangeModelContent(() => {
            onChangeRef.current(editor.getValue());
          });
          editorRef.current = editor;
          setReady(true);
        }
      } catch (err) {
        console.error('[editor] monaco failed to load', err);
        if (!disposed) setFailed(true);
      }
    })();
    return () => {
      disposed = true;
      editorRef.current?.dispose?.();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  if (failed) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        className="w-full rounded-xl border border-white/10 bg-slate-950/80 p-3 font-mono text-[13px] leading-relaxed text-slate-200 focus-ring"
        style={{ height }}
        aria-label="Script editor (plain text fallback)"
      />
    );
  }

  return (
    <div className="relative overflow-hidden rounded-xl border border-white/10 bg-slate-950/80">
      {!ready && (
        <div className="absolute inset-0 grid place-items-center text-xs text-slate-500" style={{ height }}>
          Loading editor…
        </div>
      )}
      <div ref={containerRef} style={{ height }} />
    </div>
  );
}
