import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm'
}

function resolveBase() {
  const raw = process.env.PREVIEW_BASE
  if (!raw || raw === '.' || raw === './') return './'
  return raw.endsWith('/') ? raw : raw + '/'
}

// 预览中继会把 /preview/<id>/ 前缀「原样」转发到本机 dev server；但 Vite dev 注入的
// /@vite/client、/src/main.js 等是根绝对路径，在中继下丢前缀 → 404 → 白屏。
// 且实测预览进程里并未注入 PREVIEW_BASE，无法靠 --base 精确对齐。
// 方案：预览请求（带前缀 / 或来自非本机）直接返回「预构建的 dist 静态文件」——
// dist/index.html 用相对 ./assets，浏览器会自然解析成 /preview/<id>/assets，任意前缀都能加载。
// 本地根路径请求仍交给 Vite dev，保留完整 HMR。configureServer 仅在 dev 生效，不影响部署产物。
function previewStaticAssets() {
  return {
    name: 'preview-static-assets',
    configureServer(server) {
      // 直接 use（不 return 后置钩子）→ 在 Vite 内部中间件之前执行，优先拦截预览请求
      server.middlewares.use((req, res, next) => {
        const parsed = (req.url || '/').split('?')[0]
        let raw
        try { raw = decodeURIComponent(parsed) } catch { raw = parsed }

        // /preview/<id> 不带尾斜杠时补齐，保证相对 ./assets 解析到 /preview/<id>/assets
        if (/^\/preview\/[^/]+$/.test(raw)) {
          res.writeHead(301, { Location: raw + '/' })
          res.end()
          return
        }

        const preview = raw.match(/^\/preview\/[^/]+\/(.*)$/)
        const host = req.headers.host || ''
        const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(host)
        // 仅拦截：带前缀的请求 / dist 资源路径 / 非本机来源的入口请求
        if (!preview && !/^\/assets\//.test(raw) && (isLocal || (raw !== '/' && raw !== '/index.html'))) {
          return next()
        }

        let rel = preview ? '/' + preview[1] : raw
        if (rel === '/' || rel === '') rel = '/index.html'
        const file = path.resolve(distDir, '.' + rel)
        if (!file.startsWith(distDir + path.sep) && file !== path.join(distDir, 'index.html')) {
          return next()
        }
        fs.readFile(file, (err, data) => {
          if (err) return next()
          res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(data)
        })
      })
    }
  }
}

export default defineConfig({
  base: resolveBase(),
  plugins: [vue(), previewStaticAssets()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 900
  }
})
