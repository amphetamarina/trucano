#!/usr/bin/env node
// Checks the Trucano fork's declared seams against upstream/main.
//
//   node scripts/fork-check-seams.mjs
//
// Reads fork/seams.md (the closed list of upstream files the fork may touch,
// with a line budget each) and compares the tree with upstream/main:
//
//   - files that are purely the brand (what scripts/fork-brand.mjs --apply
//     generates, text or asset, including the Tuca.tsx -> Truca.tsx rename)
//     are ignored on purpose;
//   - new files listed as Trajectory's, the fork's, tooling or test-generated
//     are ignored on purpose;
//   - every other changed file must be in the seams list, every seam must still
//     have its change, and its non-brand diff must fit the budget;
//   - otherwise it exits non-zero and lists what is out of place.
//
// Base ref defaults to upstream/main, or its merge-base with HEAD when upstream
// has moved ahead and the fork has not synced yet (the upstream the fork is
// actually based on). FORK_SEAMS_BASE overrides it (for a disposable clone).
// FORK_BRAND_ROOT points at another checkout root.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadBrand, wordApply, brandTextForward, assetPairs } from './fork-brand.mjs'

const ROOT = process.env.FORK_BRAND_ROOT
  ? path.resolve(process.env.FORK_BRAND_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const git = (args, opts = {}) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts })

function resolveBase() {
  if (process.env.FORK_SEAMS_BASE) return process.env.FORK_SEAMS_BASE
  const ref = 'upstream/main'
  const full = git(['rev-parse', '--verify', ref])
  if (full.status !== 0) fail(`ref ${ref} não existe (configure o remoto upstream ou passe FORK_SEAMS_BASE)`)
  const refSha = full.stdout.trim()
  const mb = git(['merge-base', 'HEAD', ref])
  if (mb.status !== 0) fail(`merge-base entre HEAD e ${ref} falhou`)
  const mbSha = mb.stdout.trim()
  if (mbSha && mbSha !== refSha) return mbSha
  return ref
}

let BASE = ''

function fail(msg) {
  console.log(`FALHA: ${msg}`)
  process.exit(1)
}

function loadSeams(root) {
  const file = path.join(root, 'fork', 'seams.md')
  if (!fs.existsSync(file)) fail(`fork/seams.md não encontrado em ${root}`)
  const text = fs.readFileSync(file, 'utf8')
  const sections = text.split(/^## /m)
  const seams = new Map()
  const ignored = { trajectoryNew: [], forkNew: [], tooling: [] }

  for (const sec of sections.slice(1)) {
    const nl = sec.indexOf('\n')
    const heading = (nl < 0 ? sec : sec.slice(0, nl)).trim()
    const body = nl < 0 ? '' : sec.slice(nl + 1)
    const h = heading.toLowerCase()
    if (h.includes('costura')) {
      for (const line of body.split('\n')) {
        const m = line.match(/^\|\s*`([^`]+)`\s*\|.*\|\s*(\d+)\s*\|\s*$/)
        if (!m) continue
        if (seams.has(m[1])) fail(`fork/seams.md lista ${m[1]} duas vezes`)
        seams.set(m[1], { budget: Number(m[2]), heading })
      }
    } else if (h.includes('ignorad')) {
      const target = h.includes('trajetória') ? 'trajectoryNew' : h.includes('novos arquivos do fork') ? 'forkNew' : 'tooling'
      for (const line of body.split('\n')) {
        const m = line.match(/^-\s*`([^`]+)`/)
        if (m) ignored[target].push(m[1])
      }
    }
  }
  if (!seams.size) fail('fork/seams.md não tem nenhuma costura (tabela com | `arquivo` | ... | N |)')
  return { seams, ignored }
}

function matchesAny(file, list) {
  return list.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p))
}

function changedFiles() {
  const status = new Map()
  const diff = git(['-c', 'core.quotepath=false', 'diff', '--name-status', '--no-renames', BASE, '--'])
  if (diff.status !== 0) fail(`git diff contra ${BASE} falhou: ${diff.stderr.trim() || 'ref inexistente?'}`)
  for (const line of diff.stdout.split('\n')) {
    if (!line.trim()) continue
    const tab = line.indexOf('\t')
    if (tab < 0) continue
    const st = line.slice(0, tab).trim()
    const file = line.slice(tab + 1).trim()
    status.set(file, st[0])
  }
  const untracked = git(['-c', 'core.quotepath=false', 'ls-files', '--others', '--exclude-standard'])
  if (untracked.status === 0) {
    for (const line of untracked.stdout.split('\n')) {
      if (line.trim()) status.set(line.trim(), 'A')
    }
  }
  return status
}

const upstreamCache = new Map()
function upstreamContent(file) {
  if (upstreamCache.has(file)) return upstreamCache.get(file)
  const r = git(['show', `${BASE}:${file}`])
  const out = r.status === 0 ? r.stdout : null
  upstreamCache.set(file, out)
  return out
}

function brandedUpstream(file, brand) {
  const renamed = brand.renames?.find((r) => r.to === file)
  const upstreamFile = renamed ? renamed.from : file
  const up = upstreamContent(upstreamFile)
  if (up == null) return null
  return brandTextForward(wordApply(up, brand), file, brand)
}

function countDelta(a, b) {
  if (a === b) return 0
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trucano-seams-'))
  const fa = path.join(dir, 'a')
  const fb = path.join(dir, 'b')
  try {
    fs.writeFileSync(fa, a)
    fs.writeFileSync(fb, b)
    const r = spawnSync('git', ['diff', '--no-index', '--numstat', '--', fa, fb], { encoding: 'utf8' })
    if (r.status !== 0 && r.status !== 1) throw new Error(r.stderr || 'git diff --no-index falhou')
    const line = (r.stdout || '').split('\n').find((l) => l.trim())
    if (!line) return 0
    const [adds, dels] = line.split('\t')
    if (adds === '-') return 1
    return Number(adds) + Number(dels)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function main() {
  const brand = loadBrand(ROOT)
  BASE = resolveBase()
  const { seams, ignored } = loadSeams(ROOT)
  const changed = changedFiles()
  const assets = new Map(assetPairs(brand).map((a) => [a.file, a]))

  const problems = []
  const stats = {
    brand: 0,
    brandRename: 0,
    trajNew: 0,
    forkNew: 0,
    tooling: 0,
    seams: 0,
  }
  const seamResults = []
  const seenSeams = new Set()

  const isPureBrand = (file, status) => {
    // The old Tuca.tsx side of the brand rename.
    if (status === 'D') {
      const r = brand.renames?.find((x) => x.from === file)
      return Boolean(r && fs.existsSync(path.join(ROOT, r.to)))
    }
    const asset = assets.get(file)
    if (asset) {
      const abs = path.join(ROOT, file)
      if (!fs.existsSync(abs)) return false
      const master = fs.readFileSync(path.join(ROOT, asset.master))
      return Buffer.compare(fs.readFileSync(abs), master) === 0
    }
    const abs = path.join(ROOT, file)
    if (!fs.existsSync(abs)) return false
    const expected = brandedUpstream(file, brand)
    if (expected == null) return false
    return fs.readFileSync(abs, 'utf8') === expected
  }

  const files = [...changed.keys()].sort()
  for (const file of files) {
    const status = changed.get(file)

    if (matchesAny(file, ignored.tooling)) { stats.tooling++; continue }
    if (matchesAny(file, ignored.trajectoryNew)) { stats.trajNew++; continue }
    if (matchesAny(file, ignored.forkNew)) { stats.forkNew++; continue }

    if (seams.has(file)) {
      seenSeams.add(file)
      const seam = seams.get(file)
      const abs = path.join(ROOT, file)
      if (status === 'D' || !fs.existsSync(abs)) {
        problems.push(`costura sumiu: ${file} não existe mais`)
        continue
      }
      const expected = brandedUpstream(file, brand)
      if (expected == null) {
        problems.push(`costura não existe no upstream: ${file} (BASE=${BASE})`)
        continue
      }
      const current = fs.readFileSync(abs, 'utf8')
      const delta = countDelta(expected, current)
      seamResults.push({ file, delta, budget: seam.budget })
      stats.seams++
      if (delta === 0) problems.push(`costura sem alteração não-marca: ${file} (0/${seam.budget})`)
      else if (delta > seam.budget) problems.push(`costura estourada: ${file} ${delta}/${seam.budget} linhas`)
      continue
    }

    if (isPureBrand(file, status)) {
      if (changed.get(file) === 'D' || (brand.renames ?? []).some((r) => r.to === file)) stats.brandRename++
      else stats.brand++
      continue
    }

    problems.push(`fora da lista: ${file} (${status})`)
  }

  for (const file of [...seams.keys()].sort()) {
    if (!seenSeams.has(file)) problems.push(`faltar arquivo da lista: ${file} não aparece no diff contra ${BASE}`)
  }

  console.log(`Costuras do fork contra ${BASE}:`)
  console.log(`  ignorados (marca gerada pelo fork-brand.mjs): ${stats.brand} arquivo(s), ${stats.brandRename} lado(s) de rename`)
  console.log(`  ignorados (novos da Trajetória): ${stats.trajNew} arquivo(s)`)
  console.log(`  ignorados (novos do fork): ${stats.forkNew} arquivo(s)`)
  console.log(`  ignorados (ferramentas do fork / gerados pelo teste): ${stats.tooling} arquivo(s)`)
  console.log(`  costuras declaradas: ${seams.size} (${seamResults.length} presentes no diff)`)
  for (const r of seamResults) console.log(`    ${r.delta > r.budget ? 'ESTOUROU' : 'ok'} ${r.file}: ${r.delta}/${r.budget} linhas`)

  if (problems.length) {
    console.log(`\nFALHA: ${problems.length} problema(s):`)
    for (const p of problems) console.log(`  - ${p}`)
    process.exitCode = 1
  } else {
    console.log(`\nok: todas as ${seamResults.length} costuras dentro do orçamento; nenhum arquivo fora da lista.`)
  }
}

try {
  main()
} catch (e) {
  fail(e.message)
}
