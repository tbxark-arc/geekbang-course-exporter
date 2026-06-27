import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';

export default defineConfig({
  plugins: [
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: 'Geekbang Course Markdown Exporter',
        namespace: 'https://github.com/tbxark/geek-downloader',
        version: '0.1.0',
        description: 'Export current Geekbang course articles as Markdown zip with local images.',
        match: ['https://time.geekbang.org/column/article/*'],
        grant: ['GM_xmlhttpRequest', 'GM_addStyle'],
        connect: ['time.geekbang.org', '*'],
        'run-at': 'document-idle'
      },
      build: {
        fileName: 'geekbang-course-exporter.user.js'
      }
    })
  ],
  build: {
    emptyOutDir: true,
    minify: false,
    target: 'es2020'
  }
});
