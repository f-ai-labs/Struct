/*
 * Git operations for the desktop shell.
 *
 * All commands are spawned with an argument array (never a shell string) so
 * branch names, commit messages and file paths cannot be interpreted as shell
 * syntax. The renderer/agent talks to this through `git_op` in main.cjs.
 */
const { spawn } = require('node:child_process')
const { stat } = require('node:fs/promises')
const { isAbsolute, relative, resolve } = require('node:path')

const MAX_OUTPUT = 512 * 1024
const DEFAULT_TIMEOUT_MS = 60_000
const NETWORK_TIMEOUT_MS = 180_000

function capAppend(current, chunk) {
  if (current.length >= MAX_OUTPUT) return current
  const next = chunk.toString('utf8')
  return current.length + next.length <= MAX_OUTPUT
    ? current + next
    : current + next.slice(0, MAX_OUTPUT - current.length)
}

function runGit(cwd, args, options = {}) {
  const timeoutMs = Math.max(1_000, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS)
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: envFlag(process.env.GIT_OPTIONAL_LOCKS),
    LC_ALL: process.env.LC_ALL || 'C',
  }
  return new Promise((resolvePromise, rejectPromise) => {
    let child
    try {
      child = spawn('git', args, {
        cwd,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      rejectPromise(new Error(`Failed to start git: ${error.message}`))
      return
    }
    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false

    child.stdout.on('data', (chunk) => { stdout = capAppend(stdout, chunk) })
    child.stderr.on('data', (chunk) => { stderr = capAppend(stderr, chunk) })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const message = error && error.code === 'ENOENT'
        ? 'Git is not installed or is not available on PATH.'
        : `Failed to run git: ${error.message}`
      rejectPromise(new Error(message))
    })
    const timer = setTimeout(() => {
      timedOut = true
      try { child.kill() } catch { /* already exited */ }
    }, timeoutMs)
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({
        exitCode: typeof code === 'number' ? code : null,
        stdout,
        stderr,
        timedOut,
      })
    })
  })
}

/** Keep a user-set GIT_OPTIONAL_LOCKS value, otherwise default it off. */
function envFlag(value) {
  return typeof value === 'string' && value !== '' ? value : '0'
}

function combinedOutput(result) {
  const parts = []
  if (result.stdout && result.stdout.trim()) parts.push(result.stdout.trim())
  if (result.stderr && result.stderr.trim()) parts.push(result.stderr.trim())
  return parts.join('\n')
}

function formatResult(result, fallback = '') {
  const output = combinedOutput(result)
  const timedOutNote = result.timedOut ? 'Git command timed out and was stopped.' : ''
  return {
    ok: !result.timedOut && result.exitCode === 0,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    stdout: result.stdout,
    stderr: result.stderr,
    output: [output, timedOutNote].filter(Boolean).join('\n') || fallback,
  }
}

function failure(message) {
  return { ok: false, exitCode: 1, timedOut: false, stdout: '', stderr: message, output: message }
}

function validateCwd(value) {
  const cwd = typeof value === 'string' ? value.trim() : ''
  if (!cwd) throw new Error('git requires a working folder.')
  if (cwd.includes('\0')) throw new Error('Invalid working folder path.')
  return resolve(cwd)
}

async function assertDirectory(cwd) {
  const info = await stat(cwd).catch((error) => {
    throw new Error(`Folder is not accessible: ${error.message}`)
  })
  if (!info.isDirectory()) throw new Error(`Not a folder: ${cwd}`)
}

async function git(cwd, args, timeoutMs = DEFAULT_TIMEOUT_MS) {
  return runGit(cwd, args, { timeoutMs })
}

async function repoRoot(cwd) {
  const result = await git(cwd, ['rev-parse', '--show-toplevel'], 5_000)
  if (result.exitCode !== 0 || result.timedOut) return null
  const root = result.stdout.trim()
  return root ? resolve(root) : null
}

async function hasHead(root) {
  const result = await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], 5_000)
  return result.exitCode === 0 && !result.timedOut
}

async function currentBranch(root) {
  const result = await git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], 5_000)
  if (result.exitCode !== 0 || result.timedOut) return null
  const branch = result.stdout.trim()
  return branch || null
}

async function upstreamOf(root) {
  const result = await git(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], 5_000)
  if (result.exitCode !== 0 || result.timedOut) return null
  const upstream = result.stdout.trim()
  return upstream || null
}

async function configGet(root, key) {
  const result = await git(root, ['config', '--get', key], 5_000)
  if (result.exitCode !== 0 || result.timedOut) return null
  const value = result.stdout.trim()
  return value || null
}

async function remoteNames(root) {
  const result = await git(root, ['remote'], 5_000)
  if (result.exitCode !== 0 || result.timedOut) return []
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function normalizePaths(root, input, options = {}) {
  const rawList = input === undefined || input === null
    ? []
    : Array.isArray(input)
      ? input
      : [input]
  const paths = []
  for (const raw of rawList) {
    if (typeof raw !== 'string') throw new Error('Git paths must be strings.')
    const trimmed = raw.trim()
    if (!trimmed) continue
    if (trimmed.includes('\0')) throw new Error('Git path contains an invalid NUL character.')
    const absolute = isAbsolute(trimmed) || /^[A-Za-z]:[\\/]/.test(trimmed)
      ? resolve(trimmed)
      : resolve(root, trimmed)
    const rel = relative(root, absolute)
    if (!rel) {
      paths.push('.')
      continue
    }
    if (rel.startsWith('..') || isAbsolute(rel)) {
      throw new Error(`Path is outside the repository: ${trimmed}`)
    }
    paths.push(rel.replace(/\\/g, '/'))
  }
  if (options.required && paths.length === 0) {
    throw new Error('At least one path is required.')
  }
  return [...new Set(paths)]
}

function validateBranchName(name) {
  const branch = String(name ?? '').trim()
  if (!branch) throw new Error('Branch name is required.')
  if (branch.startsWith('-')) throw new Error('Branch name cannot start with "-".')
  if (/[\0\r\n]/.test(branch)) throw new Error('Branch name contains invalid characters.')
  return branch
}

async function statusSnapshot(cwd) {
  const root = await repoRoot(cwd)
  if (!root) {
    return {
      isRepo: false,
      cwd,
      error: 'This folder is not a Git repository.',
    }
  }
  const [status, branches, remotes] = await Promise.all([
    git(root, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all'], 30_000),
    git(root, ['for-each-ref', '--format=%(refname:short)%09%(HEAD)%09%(upstream:short)%09%(upstream:track)', 'refs/heads'], 10_000),
    git(root, ['remote', '-v'], 10_000),
  ])
  if (status.exitCode !== 0 || status.timedOut) {
    return {
      isRepo: false,
      cwd,
      error: combinedOutput(status) || 'Unable to read git status.',
    }
  }
  return {
    isRepo: true,
    cwd,
    root,
    statusRaw: status.stdout,
    branchesRaw: branches.exitCode === 0 && !branches.timedOut ? branches.stdout : '',
    remotesRaw: remotes.exitCode === 0 && !remotes.timedOut ? remotes.stdout : '',
  }
}

async function stage(root, a) {
  const paths = normalizePaths(root, a.paths)
  const pathspecs = paths.length ? paths : ['.']
  const result = await git(root, ['--literal-pathspecs', 'add', '-A', '--', ...pathspecs], 60_000)
  return formatResult(result, paths.length ? `Staged ${paths.length} path(s).` : 'Staged all changes.')
}

async function unstage(root, a) {
  const paths = normalizePaths(root, a.paths)
  const pathspecs = paths.length ? paths : ['.']
  const result = await hasHead(root)
    ? await git(root, ['--literal-pathspecs', 'reset', '-q', 'HEAD', '--', ...pathspecs], 30_000)
    : await git(root, ['--literal-pathspecs', 'rm', '-r', '--cached', '--ignore-unmatch', '--', ...pathspecs], 30_000)
  return formatResult(result, paths.length ? `Unstaged ${paths.length} path(s).` : 'Unstaged all changes.')
}

async function discard(root, a) {
  const paths = normalizePaths(root, a.paths, { required: true })
  const outputs = []
  let ok = true
  let lastFailure = null
  for (const path of paths) {
    const tracked = await git(root, ['--literal-pathspecs', 'ls-files', '--error-unmatch', '--', path], 5_000)
    const result = tracked.exitCode === 0 && !tracked.timedOut
      ? await git(root, ['--literal-pathspecs', 'restore', '--worktree', '--', path], 15_000)
      : await git(root, ['--literal-pathspecs', 'clean', '-f', '-d', '--', path], 15_000)
    const output = combinedOutput(result)
    if (output) outputs.push(output)
    if (result.exitCode !== 0 || result.timedOut) {
      ok = false
      lastFailure = result
    }
  }
  if (!ok && lastFailure) {
    return {
      ...formatResult(lastFailure, 'Failed to discard changes.'),
      output: outputs.join('\n') || formatResult(lastFailure).output,
    }
  }
  return {
    ok: true,
    exitCode: 0,
    timedOut: false,
    stdout: '',
    stderr: '',
    output: outputs.join('\n') || `Discarded changes in ${paths.length} path(s).`,
  }
}

async function commit(root, a) {
  const message = String(a.message ?? '').trim()
  if (!message) throw new Error('Commit message is required.')
  if (message.includes('\0')) throw new Error('Commit message contains an invalid character.')
  if (a.stageAll === true || a.stage_all === true) {
    const add = await git(root, ['add', '-A'], 60_000)
    if (add.exitCode !== 0 || add.timedOut) return formatResult(add, 'Failed to stage changes.')
  }
  const result = await git(root, ['commit', '-m', message], 60_000)
  return formatResult(result, 'Committed changes.')
}

async function diff(root, a) {
  const paths = a.path ? normalizePaths(root, [a.path]) : []
  const args = ['--no-pager', 'diff', '--no-color']
  if (a.staged === true) args.push('--cached')
  if (paths.length) args.push('--', ...paths)
  const result = await git(root, args, 30_000)
  return formatResult(result, '(no changes)')
}

async function branchOp(root, a) {
  const mode = String(a.mode ?? 'list')
  if (mode === 'list') {
    const result = await git(root, ['branch', '-vv', '--no-color'], 10_000)
    return formatResult(result, '(no branches)')
  }
  const name = validateBranchName(a.name)
  if (mode === 'create') {
    const result = await git(root, ['switch', '-c', name], 30_000)
    return formatResult(result, `Created and switched to branch ${name}.`)
  }
  if (mode === 'switch') {
    const result = await git(root, ['switch', name], 30_000)
    return formatResult(result, `Switched to branch ${name}.`)
  }
  if (mode === 'delete') {
    const result = await git(root, ['branch', '-d', name], 30_000)
    return formatResult(result, `Deleted branch ${name}.`)
  }
  return failure(`Unknown git_branch action: ${mode}`)
}

async function fetchRemote(root) {
  const result = await git(root, ['fetch', '--all', '--prune'], NETWORK_TIMEOUT_MS)
  return formatResult(result, 'Fetched remote updates.')
}

async function pullRemote(root) {
  const branch = await currentBranch(root)
  if (!branch) return failure('Cannot pull while HEAD is detached. Switch to a branch first.')
  const upstream = await upstreamOf(root)
  if (!upstream) return failure('No upstream branch is configured. Publish this branch first.')
  const result = await git(root, ['pull', '--no-edit'], NETWORK_TIMEOUT_MS)
  return formatResult(result, 'Already up to date.')
}

async function publishRemote(root) {
  const branch = await currentBranch(root)
  if (!branch) return failure('Cannot publish while HEAD is detached. Switch to a branch first.')
  const remotes = await remoteNames(root)
  if (remotes.length === 0) {
    return failure('No git remote is configured. Add a remote first (for example: git remote add origin <url>).')
  }
  const configured = await configGet(root, `branch.${branch}.remote`)
  const remote = configured && configured !== '.' && remotes.includes(configured)
    ? configured
    : remotes.includes('origin')
      ? 'origin'
      : remotes[0]
  const result = await git(root, ['push', '-u', remote, branch], NETWORK_TIMEOUT_MS)
  return formatResult(result, `Published branch ${branch} to ${remote}.`)
}

async function pushRemote(root) {
  const branch = await currentBranch(root)
  if (!branch) return failure('Cannot push while HEAD is detached. Switch to a branch first.')
  const upstream = await upstreamOf(root)
  if (!upstream) return publishRemote(root)
  const result = await git(root, ['push'], NETWORK_TIMEOUT_MS)
  return formatResult(result, 'Pushed commits.')
}

async function syncRemote(root) {
  const branch = await currentBranch(root)
  if (!branch) return failure('Cannot sync while HEAD is detached. Switch to a branch first.')
  const upstream = await upstreamOf(root)
  if (!upstream) return publishRemote(root)

  const pull = await git(root, ['pull', '--no-edit'], NETWORK_TIMEOUT_MS)
  const pullResult = formatResult(pull, 'Already up to date.')
  if (!pullResult.ok) return { ...pullResult, step: 'pull' }

  const push = await git(root, ['push'], NETWORK_TIMEOUT_MS)
  const pushResult = formatResult(push, 'Everything up to date.')
  return {
    ok: pushResult.ok,
    exitCode: pushResult.exitCode,
    timedOut: pushResult.timedOut,
    stdout: `${pull.stdout}${push.stdout}`,
    stderr: `${pull.stderr}${push.stderr}`,
    output: [pullResult.output, pushResult.output].filter(Boolean).join('\n') || 'Synced.',
    step: pushResult.ok ? 'done' : 'push',
  }
}

async function remoteOp(root, a) {
  const mode = String(a.mode ?? 'list')
  if (mode === 'list') {
    const result = await git(root, ['remote', '-v'], 10_000)
    return formatResult(result, '(no remotes configured)')
  }
  if (mode === 'add') {
    const name = String(a.name ?? '').trim()
    const url = String(a.url ?? '').trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
      return failure('Remote name must contain only letters, numbers, dots, underscores or dashes.')
    }
    if (!url || url.includes('\0')) return failure('Remote URL is required.')
    const result = await git(root, ['remote', 'add', name, url], 15_000)
    return formatResult(result, `Added remote ${name}.`)
  }
  return failure(`Unknown git_remote action: ${mode}`)
}

async function gitOp(a) {
  const args = a && typeof a === 'object' ? a : {}
  const cwd = validateCwd(args.cwd)
  await assertDirectory(cwd)
  const action = String(args.action || 'status')

  if (action === 'init') {
    const result = await git(cwd, ['init'], 30_000)
    const formatted = formatResult(result, 'Initialized empty Git repository.')
    if (!formatted.ok) return formatted
    const root = await repoRoot(cwd)
    return { ...formatted, root: root || cwd }
  }

  const root = action === 'status' ? cwd : await repoRoot(cwd)
  if (action === 'status') return statusSnapshot(cwd)
  if (!root) {
    return failure('This folder is not a Git repository. Initialize a repository first.')
  }

  switch (action) {
    case 'diff': return diff(root, args)
    case 'stage': return stage(root, args)
    case 'unstage': return unstage(root, args)
    case 'discard': return discard(root, args)
    case 'commit': return commit(root, args)
    case 'branch': return branchOp(root, args)
    case 'fetch': return fetchRemote(root)
    case 'pull': return pullRemote(root)
    case 'push': return pushRemote(root)
    case 'publish': return publishRemote(root)
    case 'sync': return syncRemote(root)
    case 'remote': return remoteOp(root, args)
    default: return failure(`Unknown git action: ${action}`)
  }
}

module.exports = { gitOp, runGit }
