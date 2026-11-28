#!/bin/sh
# 预览服务：先构建相对路径资源的 dist，再启动带「前缀静态资源中间件」的 Vite dev。
# 中继把 /preview/<id>/ 前缀原样转发过来，中间件直接返回 dist 里的静态文件，
# 绕开 Vite dev 根绝对路径 @vite/client 丢前缀导致的白屏；实测预览进程未注入 PREVIEW_BASE，
# 因此改用「相对 base 的构建产物 + 前缀剥离」这一不依赖环境变量的方案。
# 本地 npm run dev 访问根路径仍是完整 HMR 开发服务。
set -e
echo '[preview] building dist'
npm run build
echo '[preview] starting dev server on 0.0.0.0:3000'
exec npm run dev -- --host 0.0.0.0 --port 3000
