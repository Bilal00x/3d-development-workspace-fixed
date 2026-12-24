import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  const plugins = [react(), tailwindcss()];

  // Source-location tags are a development aid: they stamp file/line attributes
  // onto every JSX element. They are never added to production builds.
  if (mode !== 'production') {
    try {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore -- optional, untyped local dev plugin (gitignored)
      const m = await import('./.vite-source-tags.js');
      plugins.push(m.sourceTags());
    } catch {
      // Plugin file not present (e.g. a fresh clone): run without source tags.
    }
  }

  const env = loadEnv(mode, process.cwd(), ['VITE_', 'NEXT_PUBLIC_']);
  const processEnvDefines: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    processEnvDefines[`process.env.${key}`] = JSON.stringify(value);
  }

  // Dev server: only local hostnames are accepted by default (protects against
  // DNS-rebinding). Add more with DEV_ALLOWED_HOSTS=foo.local,bar.example.
  const extraHosts = (process.env.DEV_ALLOWED_HOSTS || '')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);

  return {
    plugins,
    server: { host: true, allowedHosts: ['localhost', '127.0.0.1', '.local', ...extraHosts] },
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: processEnvDefines,
  };
});
