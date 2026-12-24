export type ScriptAction =
  | { type: 'setTransform'; id: string; transform: { position?: number[]; rotation?: number[]; scale?: number[] } }
  | { type: 'addPrimitive'; kind: string; name?: string }
  | { type: 'rename'; id: string; name: string };

export interface ScriptRunResult {
  logs: string[];
  error?: string;
  actions: ScriptAction[];
}

/**
 * Executes a user script inside a Web Worker with a limited `engine` API.
 *
 * Isolation (best effort, not a security boundary against hostile code):
 *  - the worker has no DOM and no access to the page's cookies or localStorage;
 *  - network and messaging globals (fetch, XMLHttpRequest, WebSocket, importScripts,
 *    indexedDB) are removed before the script runs, so simple exfiltration is blocked;
 *  - the host applies only the structured `actions` the script returns;
 *  - runs longer than `timeoutMs` are terminated.
 */
export function runScript(code: string, sceneSnapshot: unknown, timeoutMs = 8000): Promise<ScriptRunResult> {
  return new Promise((resolve) => {
    const workerSource = `
      const post = self.postMessage.bind(self);
      const logs = [];
      const actions = [];
      const format = (args) => args.map((a) => {
        if (typeof a === 'object') { try { return JSON.stringify(a); } catch { return String(a); } }
        return String(a);
      }).join(' ');
      const sandboxConsole = {
        log: (...args) => { const text = format(args); logs.push(text); post({ type: 'log', text }); },
        warn: (...args) => { const text = format(args); logs.push('[warn] ' + text); post({ type: 'log', text: '[warn] ' + text }); },
        error: (...args) => { const text = format(args); logs.push('[error] ' + text); post({ type: 'log', text: '[error] ' + text }); },
      };
      const engine = {
        log: (...args) => sandboxConsole.log(...args),
        getScene: () => sceneSnapshot,
        find: (name) => {
          const stack = [sceneSnapshot];
          while (stack.length) {
            const current = stack.pop();
            for (const node of current.children || []) {
              if (node.name === name) return node;
              stack.push(node);
            }
          }
          return null;
        },
        setTransform: (id, transform) => { actions.push({ type: 'setTransform', id, transform }); },
        addPrimitive: (kind, name) => { actions.push({ type: 'addPrimitive', kind, name }); },
        rename: (id, name) => { actions.push({ type: 'rename', id, name }); },
      };
      for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB']) {
        try { self[name] = undefined; } catch (e) { /* not configurable in this worker */ }
      }
      self.addEventListener('message', (event) => {
        const { code, sceneSnapshot } = event.data;
        try {
          const fn = new Function('engine', 'console', 'scene', code);
          fn(engine, sandboxConsole, sceneSnapshot);
          post({ type: 'done', logs, actions });
        } catch (err) {
          post({ type: 'error', logs, actions, error: String(err && err.message ? err.message : err) });
        }
      }, { once: true });
    `;

    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    const logs: string[] = [];
    let settled = false;

    const finish = (result: ScriptRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({ logs, error: 'Script timed out after 8s', actions: [] });
    }, timeoutMs);

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data || {};
      if (data.type === 'log') {
        logs.push(data.text);
      } else if (data.type === 'done') {
        finish({ logs, actions: data.actions || [] });
      } else if (data.type === 'error') {
        finish({ logs, error: data.error, actions: data.actions || [] });
      }
    };
    worker.onerror = (event) => {
      finish({ logs, error: event.message || 'Script error', actions: [] });
    };

    worker.postMessage({ code, sceneSnapshot });
  });
}
