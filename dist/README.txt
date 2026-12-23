AI伴游 · H5 静态演示包

用法：把本目录整体上传到任意静态托管（Netlify Drop / Cloudflare Pages / GitHub Pages / 对象存储）。
没有后端也能完整演示：所有接口失败都会自动降级到 core/ 里的本地规则、离线短语与行程算法。
本地预览：npx serve . 或 python -m http.server 8080，然后打开 http://localhost:8080
