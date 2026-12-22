import { defineConfig, type Plugin } from 'vite'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { markWorkspace } from './src/shared/product/offlineShell.js'

function trainingOffline(): Plugin {
  return {
    name: 'tanmay-release-marker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const entry = bundle['index.html']
      if (!entry || entry.type !== 'asset') return
      entry.source = markWorkspace(String(entry.source), bundle, readFileSync('public/sw.js', 'utf8'))
      // An inert URL for the idle cache warmup, never a startup modulepreload.
      const training = Object.keys(bundle).find(file => /^assets\/trenink-data-[\w-]{8,}\.js$/.test(file))
      const html = training ? String(entry.source).replace('</head>',
        '<meta name="tanmay-training-offline" content="/' + training + '">\n  </head>') : String(entry.source)
      let revision = process.env.WORKERS_CI_COMMIT_SHA || ''
      if (!/^[0-9a-f]{40}$/i.test(revision)) {
        try {
          revision = execFileSync('git', ['rev-parse', 'HEAD'], {
            encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
          }).trim()
        } catch {
          revision = ''
        }
      }
      if (!/^[0-9a-f]{40}$/i.test(revision)) {
        revision = createHash('sha256').update(html).update(readFileSync('public/sw.js'))
          .update(readFileSync('public/_headers')).digest('hex')
      }
      entry.source = html.replace('</head>', '<meta name="tanmay-release" content="' + revision + '">\n  </head>')
      this.emitFile({ type: 'asset', fileName: 'verze.txt', source: revision + '\n' })
    }
  }
}

export default defineConfig({
  plugins: [react(), trainingOffline()],
  build: {
    rollupOptions: {
      output: {
        // Match the coach app. Keep only standalone catalogue data in the
        // long-lived chunk so it cannot import the application back.
        manualChunks(id) {
          const file = id.replaceAll('\\', '/').split('?')[0]
          // Keep the audit contexts and copy corrections in the lazy training chunk.
          if (file.endsWith('/training/plainCopyData.js')) return
          if (!/\/src\/training\/([^/]+Data|legacyCatalogSeeds)\.js$/.test(file)) return
          try {
            if (/^\s*import\s[^;]{0,400}?['"]|^\s*export\s+(\*|\{[^}]*\})\s*from\s/m.test(readFileSync(file, 'utf8'))) return
          } catch { return }
          return 'katalog-data'
        },
      },
    },
  },
})
