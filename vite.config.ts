import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets, images, and gas into dist/ so relative URLs like
      // "./images/..." resolve in both Vite builds and GitHub Pages.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const foldersToCopy = [
            {src: path.resolve(__dirname, 'src/assets'), dest: path.resolve(distDir, 'src/assets')},
            {src: path.resolve(__dirname, 'images'), dest: path.resolve(distDir, 'images')},
            {src: path.resolve(__dirname, 'gas'), dest: path.resolve(distDir, 'gas')},
          ];
          for (const folder of foldersToCopy) {
            if (fs.existsSync(distDir) && fs.existsSync(folder.src)) {
              fs.cpSync(folder.src, folder.dest, {recursive: true, force: true});
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
