import { defineConfig } from 'vite';

// Relative assets also support GitHub Pages project subdirectories.
export default defineConfig({
  base: './',
  optimizeDeps: { entries: ['index.html'] },
  server: {
    watch: { ignored: ['**/.venv*/**', '**/.cache/**', '**/.tools/**', '**/backend/data/**', '**/research/local/**', '**/artifacts/**'] },
  },
});
