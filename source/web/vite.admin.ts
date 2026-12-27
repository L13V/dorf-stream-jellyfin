import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// The administrator's dashboard: a second script next to dorf.js. React and our shared parts come from the first one (src/kit.ts).
const LENT: Record<string, string> = { react: 'react', 'react/jsx-runtime': 'jsx', 'react-dom': 'dom', 'react-router': 'router', '@tanstack/react-query': 'query', '@dorf/core': 'core' }, isKit = (id: string) => /(^|[\\/])kit(\.ts)?$/.test(id);
export default defineConfig({ base: '/DorfStream/web/', plugins: [react()], publicDir: false, build: { target: 'es2020', emptyOutDir: false, assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rollupOptions: { input: 'src/admin/main.tsx', external: id => id in LENT || isKit(id), output: { format: 'iife', entryFileNames: 'admin.js', assetFileNames: 'assets/[name]-[hash][extname]', globals: id => `window.__dorfKit.${LENT[id] ?? 'kit'}` } } } });
