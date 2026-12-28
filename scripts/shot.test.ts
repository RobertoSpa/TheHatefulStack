import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, 'shot.ts')
const PORT = 5_173
const RUN_MS_MAX = 30_000

type Run = { status: null | number | string | undefined; stderr: string }

const foreignApp = createServer((_request, response) => {
  response.end('<title>Foreign</title>')
})

afterEach(() => {
  foreignApp.close()
})

const holdPort = async (): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    foreignApp.once('error', (error: NodeJS.ErrnoException) => {
      // An open dev server already holds the port, and the test needs only a busy port.
      if (error.code === 'EADDRINUSE') {
        resolve()
      } else {
        reject(error)
      }
    })
    foreignApp.listen(PORT, 'localhost', resolve)
  })
}

const shoot = async (route: string): Promise<Run> =>
  await new Promise((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, route],
      { timeout: RUN_MS_MAX },
      (error, _stdout, stderr) => {
        resolve({ status: error === null ? 0 : error.code, stderr })
      },
    )
  })

describe('shot', () => {
  it(
    'stops and names the port when a different server holds it',
    async () => {
      await holdPort()

      const run = await shoot('/')

      expect(run.stderr).toContain('Port 5173 is already in use')
      expect(run.status).toBe(1)
    },
    RUN_MS_MAX,
  )
})
