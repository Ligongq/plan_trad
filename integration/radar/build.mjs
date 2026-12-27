import { build } from '../../runtime/app/frontend/node_modules/vite/dist/node/index.js'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const root = fileURLToPath(new URL('.', import.meta.url))
const runtime = path.resolve(root, '../../runtime')
await build({
  root,
  base: '/radar/',
  configFile: false,
  resolve: {
    alias: Object.fromEntries(
      ['react', 'react-dom', 'lucide-react', 'echarts'].map((name) => [
        name,
        path.join(runtime, 'app/frontend/node_modules', name),
      ]),
    ),
  },
  build: { outDir: path.join(runtime, 'radar-dist'), emptyOutDir: true },
})
