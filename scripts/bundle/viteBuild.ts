import assert from 'node:assert'
import { type Plugin } from 'vite'

export const MODULES_FILE = '.vite/modules.json'

// Rules PKG-03, PKG-04, and SHAKE-04 read the modules of each chunk.
export const bundleModules = (): Plugin => ({
  apply: 'build',
  generateBundle(_options, bundle) {
    const modules: Record<string, Record<string, number>> = {}

    for (const output of Object.values(bundle)) {
      if (output.type === 'chunk') {
        modules[output.fileName] = Object.fromEntries(
          Object.entries(output.modules).map(([id, module]) => [
            id,
            module.renderedLength,
          ]),
        )
      } else {
        assert(output.type === 'asset')
      }
    }

    this.emitFile({
      fileName: MODULES_FILE,
      source: `${JSON.stringify(modules, null, 2)}\n`,
      type: 'asset',
    })
  },
  name: 'bundle-modules',
})
