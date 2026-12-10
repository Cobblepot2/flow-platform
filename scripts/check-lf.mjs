import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const ignored = new Set(['.git', '.local', 'node_modules', 'dist', 'coverage'])
async function check(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const filename = join(dir, entry.name)
    if (ignored.has(entry.name)) continue
    if (entry.isDirectory()) await check(filename)
    if (entry.isFile() && /\.(?:[cm]?[jt]sx?|json|sql|ya?ml|md|html)$/.test(filename)
      && (await readFile(filename)).includes(13)) {
      process.stderr.write(filename + '\n')
      process.exitCode = 1
    }
  }
}
await check('.')
