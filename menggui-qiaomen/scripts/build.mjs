import { build } from 'esbuild'
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const out = 'dist/web'
await mkdir(out, { recursive: true })
await Promise.all([
  build({
    entryPoints: ['server/index.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: 'dist/server.mjs',
    logLevel: 'info',
  }),
  build({
    entryPoints: ['web/app.tsx'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    outfile: out + '/app.js',
    minify: true,
    logLevel: 'info',
  }),
  copyFile('web/index.html', out + '/index.html'),
])
const hash = createHash('sha256')
for (const f of ['index.html', 'app.js', 'app.css']) hash.update(await readFile(out + '/' + f))
const sw = await readFile('web/offline.js', 'utf8')
await writeFile(out + '/offline.js', sw.replace('__HASH__', hash.digest('hex').slice(0, 16)))
