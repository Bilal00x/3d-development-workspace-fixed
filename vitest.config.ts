import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globals: true,
    // Unit tests never call Supabase; placeholder values only satisfy the client
    // constructor that runs when the browser modules are imported.
    env: {
      VITE_SUPABASE_URL: 'https://unit-tests.invalid',
      VITE_SUPABASE_ANON_KEY: 'unit-test-anon-key',
      NEXT_PUBLIC_SUPABASE_URL: 'https://unit-tests.invalid',
      SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-key',
    },
  },
});
