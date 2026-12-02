/**
 * Tests for the lark-cli operations, run against a stand-in executable so no
 * real profile or network is touched. POSIX only: the stand-in is a shell script.
 */
import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'

import { findCli, LarkCliError, listProfiles, useProfile } from '../lark-cli.js'

/** A minimal lark-cli: two profiles, the active one kept in the file $FAKE_LARK_STATE. */
const FAKE_CLI = `#!/bin/sh
active=$(/bin/cat "$FAKE_LARK_STATE")
if [ "$1" = "profile" ] && [ "$2" = "list" ]; then
  a=false; b=false
  [ "$active" = "alpha" ] && a=true
  [ "$active" = "测试" ] && b=true
  printf '[{"name":"alpha","appId":"cli_a","brand":"lark","active":%s},{"name":"测试","appId":"cli_b","brand":"feishu","active":%s}]\\n' "$a" "$b"
  exit 0
fi
if [ "$1" = "profile" ] && [ "$2" = "use" ]; then
  case "$3" in
    alpha|测试) printf '%s' "$3" > "$FAKE_LARK_STATE"; exit 0 ;;
  esac
  printf '{"ok":false,"error":{"message":"profile not found"}}\\n' >&2
  exit 2
fi
if [ "$1" = "--profile" ] && [ "$3" = "auth" ] && [ "$4" = "status" ]; then
  case "$2" in
    alpha) printf '{"identities":{"bot":{"status":"ready"},"user":{"status":"ready","userName":"Ada","tokenStatus":"valid"}}}\\n' ;;
    *) printf '{"identities":{"bot":{"status":"ready"}}}\\n' ;;
  esac
  exit 0
fi
exit 64
`

const skip = process.platform === 'win32' ? 'the stand-in lark-cli is a shell script' : false

describe('lark-cli operations', { skip }, () => {
  const saved = { LARK_CLI_BIN: process.env.LARK_CLI_BIN, PATH: process.env.PATH }
  let root
  let native
  let state

  before(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'lark-profiles-test-')))
    // The layout of a global npm install: bin/lark-cli links to the package's Node launcher.
    const pkg = path.join(root, 'prefix', 'lib', 'node_modules', '@larksuite', 'cli')
    await mkdir(path.join(pkg, 'scripts'), { recursive: true })
    await mkdir(path.join(pkg, 'bin'), { recursive: true })
    await mkdir(path.join(root, 'prefix', 'bin'), { recursive: true })
    native = path.join(pkg, 'bin', 'lark-cli')
    await writeFile(native, FAKE_CLI)
    await chmod(native, 0o755)
    const launcher = path.join(pkg, 'scripts', 'run.js')
    await writeFile(launcher, '#!/usr/bin/env node\nthrow new Error("the Node launcher must not be used")\n')
    await chmod(launcher, 0o755)
    await symlink(launcher, path.join(root, 'prefix', 'bin', 'lark-cli'))
    state = path.join(root, 'active')
    process.env.FAKE_LARK_STATE = state
  })

  beforeEach(async () => {
    await writeFile(state, 'alpha')
    process.env.LARK_CLI_BIN = native
    process.env.PATH = saved.PATH
  })

  after(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    delete process.env.FAKE_LARK_STATE
    await rm(root, { recursive: true, force: true })
  })

  test('LARK_CLI_BIN selects the executable', async () => {
    assert.equal(await findCli(), native)
  })

  test('a LARK_CLI_BIN that is not executable is reported as missing', async () => {
    process.env.LARK_CLI_BIN = path.join(root, 'nowhere')
    await assert.rejects(findCli(), error => error instanceof LarkCliError && error.code === 'lark-profiles/cli-missing')
  })

  test('an npm launcher on the PATH resolves to the native executable', async () => {
    delete process.env.LARK_CLI_BIN
    process.env.PATH = path.join(root, 'prefix', 'bin')
    assert.equal(await findCli(), native)
  })

  test('lists profiles with brand, default flag and sign-in state', async () => {
    assert.deepEqual(await listProfiles(), [
      { name: 'alpha', appId: 'cli_a', brand: 'lark', active: true, user: 'signed-in', userName: 'Ada', bot: true },
      { name: '测试', appId: 'cli_b', brand: 'feishu', active: false, user: 'signed-out', userName: null, bot: true },
    ])
  })

  test('switching the default returns the updated list', async () => {
    const profiles = await useProfile('测试')
    assert.deepEqual(profiles.map(profile => [profile.name, profile.active]), [['alpha', false], ['测试', true]])
    assert.equal(await readFile(state, 'utf8'), '测试')
  })

  test('a name lark-cli did not list is refused before anything runs', async () => {
    for (const name of ['beta', '--help']) {
      await assert.rejects(useProfile(name), error => error.code === 'lark-profiles/unknown-profile')
    }
    assert.equal(await readFile(state, 'utf8'), 'alpha')
  })

  test('a missing name is a bad request', async () => {
    for (const name of ['', undefined, 42]) {
      await assert.rejects(useProfile(name), error => error.code === 'lark-profiles/bad-request')
    }
  })
})
