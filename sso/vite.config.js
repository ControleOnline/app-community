import {defineConfig} from 'vite';

// Brand assets come from the app repo (src/assets/brand), the single source of the official logo.
export default defineConfig({
  server: {fs: {allow: ['..']}},
  build: {outDir: 'dist', emptyOutDir: true, sourcemap: false},
});
