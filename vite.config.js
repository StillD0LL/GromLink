import { defineConfig } from 'vite';

// GitHub Pages serves this project from https://<user>.github.io/GromLink/,
// so production builds use that sub-path; the dev server stays at "/".
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/GromLink/' : '/',
}));
