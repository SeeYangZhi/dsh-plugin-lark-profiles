/**
 * The lark-cli operations behind the Lark profiles page: list the configured
 * profiles with their sign-in state, and choose the default one. Every
 * operation shells out to the installed `lark-cli`, which stays the only
 * writer of its own configuration.
 */
import { execFile } from 'node:child_process'
import { access, constants, readdir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

const WINDOWS = process.platform === 'win32'
/** File name of the native lark-cli executable. */
const NATIVE = WINDOWS ? 'lark-cli.exe' : 'lark-cli'
/** Where the npm package keeps its native executable, relative to the package root. */
const PACKAGE_BIN = path.join('@larksuite', 'cli', 'bin', NATIVE)
const TIMEOUT_MS = 15_000

/** A failure the page can show: a stable code plus the CLI's own message. */
export class LarkCliError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'LarkCliError'
    this.code = code
  }
}

async function isExecutable(file) {
  try {
    await access(file, WINDOWS ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** Bin directories of every Node version nvm manages, newest first. */
async function nvmBinDirs(home) {
  const root = path.join(process.env.NVM_DIR || path.join(home, '.nvm'), 'versions', 'node')
  try {
    const versions = await readdir(root)
    return versions
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map(version => path.join(root, version, 'bin'))
  } catch {
    return []
  }
}

/**
 * Directories that may hold lark-cli, in search order. A GUI-launched Host
 * does not inherit the login shell's PATH, so the usual global install
 * locations are searched after it.
 */
async function searchDirs() {
  const home = homedir()
  const dirs = (process.env.PATH ?? '').split(path.delimiter)
  if (WINDOWS) {
    if (process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, 'npm'))
  } else {
    dirs.push(
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/home/linuxbrew/.linuxbrew/bin',
      path.join(home, '.local', 'bin'),
      path.join(home, '.npm-global', 'bin'),
      path.join(home, '.volta', 'bin'),
      ...await nvmBinDirs(home),
    )
  }
  return [...new Set(dirs.filter(Boolean))]
}

/**
 * Resolve lark-cli inside one directory, preferring the native executable.
 * The npm launcher is a Node script, which a Host without `node` on its PATH
 * cannot start, so a launcher is followed to the executable its package ships.
 * @returns the path to run, or undefined when the directory holds no lark-cli.
 */
async function resolveIn(dir) {
  if (WINDOWS) {
    // npm's global directory holds lark-cli.cmd beside node_modules; .cmd files need a shell, so only the .exe is used.
    for (const file of [path.join(dir, NATIVE), path.join(dir, 'node_modules', PACKAGE_BIN)]) {
      if (await isExecutable(file)) return file
    }
    return undefined
  }
  const launcher = path.join(dir, 'lark-cli')
  if (!await isExecutable(launcher)) return undefined
  try {
    const target = await realpath(launcher)
    if (path.basename(target) === 'run.js') {
      const native = path.join(path.dirname(target), '..', 'bin', NATIVE)
      if (await isExecutable(native)) return native
    }
  } catch {
    // An unreadable link target: fall back to the launcher itself.
  }
  return launcher
}

/**
 * Find the lark-cli executable: `LARK_CLI_BIN` when set, else the first match
 * on the PATH and in the usual global install directories.
 * @returns absolute path of the executable to run.
 */
export async function findCli() {
  const override = process.env.LARK_CLI_BIN
  if (override) {
    if (await isExecutable(override)) return override
    throw new LarkCliError('lark-profiles/cli-missing', `LARK_CLI_BIN points to ${override}, which is not an executable file`)
  }
  for (const dir of await searchDirs()) {
    const found = await resolveIn(dir)
    if (found !== undefined) return found
  }
  throw new LarkCliError('lark-profiles/cli-missing', 'lark-cli was not found on this machine')
}

/** Run lark-cli once and resolve with its exit code and output. */
function run(bin, args, signal) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, {
      timeout: TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
      signal,
      env: {
        ...process.env,
        LARKSUITE_CLI_NO_UPDATE_NOTIFIER: '1',
        LARKSUITE_CLI_NO_SKILLS_NOTIFIER: '1',
      },
    }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') {
        reject(new LarkCliError('lark-profiles/cli-failed', error.killed ? 'lark-cli timed out' : error.message))
        return
      }
      resolve({ code: error ? error.code : 0, stdout, stderr })
    })
  })
}

/** Read the message out of lark-cli's JSON error envelope, falling back to raw text. */
function cliMessage(result) {
  for (const text of [result.stderr, result.stdout]) {
    try {
      const message = JSON.parse(text)?.error?.message
      if (typeof message === 'string' && message !== '') return message
    } catch {
      // Not JSON; fall through to the raw text.
    }
  }
  return (result.stderr || result.stdout || `lark-cli exited with code ${result.code}`).trim().slice(0, 500)
}

function parseJson(text, what) {
  try {
    return JSON.parse(text)
  } catch {
    throw new LarkCliError('lark-profiles/cli-failed', `lark-cli returned unreadable ${what}`)
  }
}

/** Sign-in state of one profile; a failed status read leaves it unknown rather than failing the list. */
async function readAccount(bin, name, signal) {
  const result = await run(bin, ['--profile', name, 'auth', 'status', '--json'], signal)
  if (result.code !== 0) return { user: 'unknown', userName: null, bot: false }
  const status = parseJson(result.stdout, 'sign-in status')
  const user = status?.identities?.user
  const signedIn = user?.status === 'ready' && user?.tokenStatus !== 'expired'
  return {
    user: signedIn ? 'signed-in' : typeof user?.userName === 'string' ? 'expired' : 'signed-out',
    userName: typeof user?.userName === 'string' ? user.userName : null,
    bot: status?.identities?.bot?.status === 'ready',
  }
}

/** The profile rows exactly as `lark-cli profile list` reports them. */
async function readRows(bin, signal) {
  const result = await run(bin, ['profile', 'list'], signal)
  if (result.code !== 0) throw new LarkCliError('lark-profiles/cli-failed', cliMessage(result))
  const rows = parseJson(result.stdout, 'profile list')
  if (!Array.isArray(rows)) throw new LarkCliError('lark-profiles/cli-failed', 'lark-cli returned an unexpected profile list')
  return rows.filter(row => typeof row?.name === 'string' && row.name !== '')
}

/**
 * List every configured profile with its sign-in state.
 * @param signal - cancels the underlying lark-cli processes.
 * @returns the profiles in lark-cli's own order; exactly one is `active` when any exist.
 */
export async function listProfiles(signal) {
  const bin = await findCli()
  const profiles = await readRows(bin, signal)
  const accounts = await Promise.all(profiles.map(row => readAccount(bin, row.name, signal)))
  return profiles.map((row, index) => ({
    name: row.name,
    appId: typeof row.appId === 'string' ? row.appId : '',
    brand: row.brand === 'lark' ? 'lark' : 'feishu',
    active: row.active === true,
    ...accounts[index],
  }))
}

/**
 * Make one profile the default for every lark-cli call without `--profile`.
 * @param name - a profile name that `listProfiles` currently returns.
 * @param signal - cancels the underlying lark-cli processes.
 * @returns the profile list after the switch.
 */
export async function useProfile(name, signal) {
  if (typeof name !== 'string' || name === '') {
    throw new LarkCliError('lark-profiles/bad-request', 'a profile name is required')
  }
  const bin = await findCli()
  const before = await readRows(bin, signal)
  // Only names lark-cli itself reported are passed on, so no request text becomes a flag.
  if (!before.some(profile => profile.name === name)) {
    throw new LarkCliError('lark-profiles/unknown-profile', `profile "${name}" does not exist`)
  }
  const result = await run(bin, ['profile', 'use', name], signal)
  if (result.code !== 0) throw new LarkCliError('lark-profiles/cli-failed', cliMessage(result))
  return listProfiles(signal)
}
