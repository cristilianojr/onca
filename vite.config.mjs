import { defineConfig } from 'vite';
import { copy } from './src/config/site.mjs';

const escape = (text) => text.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export default defineConfig({
  plugins: [{
    name: 'site-copy',
    transformIndexHtml(html) {
      return html.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        if (!Object.hasOwn(copy, key)) throw new Error(`Missing site copy: ${key}`);
        return escape(copy[key]);
      });
    },
  }],
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/assets/source/**', '**/*.mp4', '**/.qa/**', '**/ffmpeg-*/**', '**/.ffmpeg.zip', '**/.analysis.rgb'] } },
});
