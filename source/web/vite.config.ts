import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// One script that the companion plugin adds to Jellyfin's page, plus the fonts and logos next to it.
export default defineConfig({ base: '/DorfStream/web/', plugins: [react()], define: { __BUILD__: JSON.stringify(String(Date.now())) }, build: { target: 'es2020', assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rollupOptions: { input: 'src/main.tsx', output: { format: 'iife', entryFileNames: 'dorf.js', assetFileNames: 'assets/[name]-[hash][extname]' } } } });
