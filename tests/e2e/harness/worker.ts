import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const START_TIMEOUT_MS = 60_000

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise(resolve => server.close(resolve))
  return port
}

/** Runs the built Worker in workerd through `wrangler dev`, configured entirely from here. */
export async function startWorker(options: { databaseUrl: string, vars: Record<string, string> }) {
  if (!existsSync('.output/server/index.mjs')) throw new Error('No Worker bundle found. Run `npm run build` first.')
  const [port, inspectorPort] = [await freePort(), await freePort()]
  const url = `http://localhost:${port}`
  const temp = mkdtempSync(join(tmpdir(), 'bookflow-e2e-'))
  // An explicit file keeps a developer's own .env and .dev.vars out of the run.
  writeFileSync(join(temp, 'empty.env'), '')

  const vars = { APP_URL: url, ...options.vars }
  const child = spawn(process.execPath, [
    // Not through npx or npm: signals must reach wrangler itself, which then stops workerd.
    'node_modules/wrangler/bin/wrangler.js', 'dev',
    '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(inspectorPort),
    '--test-scheduled', '--show-interactive-dev-session=false',
    '--persist-to', join(temp, 'state'), '--env-file', join(temp, 'empty.env'),
    ...Object.entries(vars).flatMap(([key, value]) => ['--var', `${key}:${value}`])
  ], {
    env: {
      ...process.env,
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: options.databaseUrl,
      WRANGLER_LOG_PATH: join(temp, 'logs'),
      WRANGLER_SEND_METRICS: 'false'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let log = ''
  const collect = (chunk: Buffer) => {
    log += chunk
  }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))

  const stop = async () => {
    child.kill('SIGTERM')
    const force = setTimeout(() => child.kill('SIGKILL'), 10_000)
    await exited
    clearTimeout(force)
    rmSync(temp, { recursive: true, force: true })
  }

  const deadline = Date.now() + START_TIMEOUT_MS
  for (;;) {
    const ready = await fetch(`${url}/api/plans`).then(response => response.ok, () => false)
    if (ready) return { url, stop, log: () => log }
    if (child.exitCode !== null || Date.now() > deadline) {
      await stop()
      throw new Error(`The Worker did not start:\n${log}`)
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
}
