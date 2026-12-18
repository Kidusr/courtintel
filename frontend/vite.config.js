import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The pipeline writes data/matches/<id>/{match.json, annotated.mp4, original.mp4} and
// data/matches/index.json. Serving ../data as the public dir makes them available at /matches/...
export default defineConfig({
  plugins: [react()],
  publicDir: '../data',
  server: { port: 3000, host: true },
  build: { copyPublicDir: true },
});
