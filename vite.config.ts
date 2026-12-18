import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import path from "node:path"
import fs from "node:fs"
import { execFile } from "node:child_process"
import type { Plugin } from "vite"

/**
 * 本地演示用：「打开文件」调用 /__open-local?id=<智能体编码>，在访达中打开对应的演示目录。
 * 只在本地开发服务器生效；目录固定在项目的 .temp/local-files 下，编码只允许字母数字和连字符。
 */
function openLocalFiles(): Plugin {
  const root = path.resolve(import.meta.dirname, ".temp/local-files")
  const samples = ["assistant.json", "agent.md", "design/需求说明.md", "evals/evaluation-cases.json"]
  return {
    name: "open-local-files",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__open-local", (req, res) => {
        const id = new URL(req.url ?? "", "http://x").searchParams.get("id") ?? ""
        if (!/^[a-z0-9-]{1,64}$/i.test(id)) { res.statusCode = 400; return res.end("bad id") }
        const dir = path.join(root, id)
        for (const f of samples) {
          const file = path.join(dir, f)
          fs.mkdirSync(path.dirname(file), { recursive: true })
          if (!fs.existsSync(file)) fs.writeFileSync(file, "")
        }
        execFile("open", [dir], (err) => { res.statusCode = err ? 500 : 200; res.end(err ? String(err) : "ok") })
      })
    },
  }
}

export default defineConfig({
  // 部署在子路径时（GitHub Pages）由 CI 传入，本地开发保持 "/"
  base: process.env.BASE_PATH || "/",
  plugins: [react(), tailwindcss(), openLocalFiles()],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  server: { port: 5180, host: "127.0.0.1" },
})
