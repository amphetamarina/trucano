// Trajetória: what a reply did, step by step, and the comments people leave on it.
//
// This module is the window's only door to it, and it is deliberately one file: the types below and
// the seven calls are the contract Reggie is landing in src/shared/trajectory.ts and src/shared/rpc.ts
// (see the plan in the thread). Once that branch is merged, the only change here is to import the
// types from ../../shared/trajectory and call `call('trajectory', …)` directly — nothing outside this
// file names a method or a field. Until then `call` is reached through `ask`, which keeps tsc from
// asking src/shared/rpc.ts for methods it doesn't have yet.
import { call } from './rpc'

export type TrajectoryNodeKind = 'job' | 'reply' | 'attempt' | 'request' | 'response' | 'step' | 'call'
export type TrajectoryStatus = 'running' | 'done' | 'error'

export interface TrajectoryNode {
  id: string // the node's identity, for a comment or a checkbox: it survives a "try again"
  key: string // stable across captures ('step:<uuid>', 'call:<uuid>'…), what the tree dedupes by
  parentId: string | null
  kind: TrajectoryNodeKind
  conversationId: string
  messageId: string | null
  agentId: string | null
  title: string
  detail: string | null
  tool: string | null
  status: TrajectoryStatus | null
  at: number
  endedAt: number | null
  ms: number | null
  seq: number
  checkedBy: string | null
  checkedAt: number | null
  noteCount: number
  hasBlob: boolean // a payload (request, response, a call's arguments) can be opened
  blobBytes: number | null
  blobCut: boolean // the payload was cut when it was kept
}

export interface TrajectoryNote {
  id: string
  nodeId: string
  personId: string
  text: string
  at: number
  editedAt: number | null
  // only in the list across conversations:
  nodeKey?: string
  nodeTitle?: string
  conversationId?: string
  agentId?: string
  messageId?: string
}

export interface TrajectoryQuery {
  conversationId?: string
  threadId?: string
  messageId?: string
  limit?: number
  before?: number
}

export interface TrajectoryNotesQuery {
  conversationId?: string
  agentId?: string
  personId?: string
  checkedOnly?: boolean
  since?: number
  limit?: number
  before?: number
}

export interface TrajectoryPage {
  nodes: TrajectoryNode[]
  nextBefore: number | null
}

export interface TrajectoryNotesPage {
  notes: TrajectoryNote[]
  nextBefore: number | null
}

interface TrajectoryApi {
  trajectory(p: TrajectoryQuery): Promise<TrajectoryPage>
  trajectoryNode(p: { nodeId: string }): Promise<{ node: TrajectoryNode; blob: string | null }>
  trajectoryCheck(p: { nodeId: string; checked: boolean }): Promise<{ node: TrajectoryNode }>
  trajectoryNoteAdd(p: { nodeId: string; text: string }): Promise<{ note: TrajectoryNote }>
  trajectoryNoteEdit(p: { noteId: string; text: string }): Promise<{ note: TrajectoryNote }>
  trajectoryNoteDelete(p: { noteId: string }): Promise<{ ok: true }>
  trajectoryNotes(q: TrajectoryNotesQuery): Promise<TrajectoryNotesPage>
}

// The core's calls, typed by the contract above (see the top of this file).
const ask = call as unknown as <M extends keyof TrajectoryApi>(method: M, params: Parameters<TrajectoryApi[M]>[0]) => ReturnType<TrajectoryApi[M]>

export const loadTrajectory = (q: TrajectoryQuery): Promise<TrajectoryPage> => ask('trajectory', q)
export const loadTrajectoryNode = (nodeId: string): Promise<{ node: TrajectoryNode; blob: string | null }> => ask('trajectoryNode', { nodeId })
export const checkTrajectoryNode = (nodeId: string, checked: boolean): Promise<{ node: TrajectoryNode }> => ask('trajectoryCheck', { nodeId, checked })
export const addTrajectoryNote = (nodeId: string, text: string): Promise<{ note: TrajectoryNote }> => ask('trajectoryNoteAdd', { nodeId, text })
export const editTrajectoryNote = (noteId: string, text: string): Promise<{ note: TrajectoryNote }> => ask('trajectoryNoteEdit', { noteId, text })
export const removeTrajectoryNote = (noteId: string): Promise<{ ok: true }> => ask('trajectoryNoteDelete', { noteId })
export const loadTrajectoryNotes = (q: TrajectoryNotesQuery): Promise<TrajectoryNotesPage> => ask('trajectoryNotes', q)

// How many nodes one page of the tree brings, and how many comments one page of the list does: the
// same sizes the core keeps (src/shared/trajectory.ts), so a page here is a page there.
export const TRAJECTORY_PAGE = 200
export const NOTES_PAGE = 200

// The nodes as a tree, in the order they happened: children by `seq`, roots first, and a node whose
// parent is on another page reads as a root (the page still makes sense from where it starts).
export function treeOf(nodes: TrajectoryNode[]): { roots: TrajectoryNode[]; children: Map<string, TrajectoryNode[]> } {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const children = new Map<string, TrajectoryNode[]>()
  const roots: TrajectoryNode[] = []
  for (const n of nodes) {
    const parent = n.parentId ? byId.get(n.parentId) : undefined
    if (!parent) {
      roots.push(n)
      continue
    }
    const list = children.get(parent.id)
    if (list) list.push(n)
    else children.set(parent.id, [n])
  }
  for (const list of children.values()) list.sort((a, b) => a.seq - b.seq)
  roots.sort((a, b) => a.seq - b.seq)
  return { roots, children }
}

// Where a node sits: the roots above it (its group) and the ones between it and the root.
export function lineageOf(nodes: TrajectoryNode[], nodeId: string): { root: TrajectoryNode | undefined; above: string[] } {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const above: string[] = []
  let at = byId.get(nodeId)
  while (at?.parentId) {
    const parent = byId.get(at.parentId)
    if (!parent) break
    above.unshift(parent.id)
    at = parent
  }
  return { root: at, above }
}

// What the tree counts for its header: the steps and calls, the marked ones, the comments.
export function tally(nodes: TrajectoryNode[]): { steps: number; checked: number; notes: number } {
  let steps = 0
  let checked = 0
  let notes = 0
  for (const n of nodes) {
    if (n.kind === 'step' || n.kind === 'call') steps++
    if (n.checkedBy) checked++
    notes += n.noteCount
  }
  return { steps, checked, notes }
}

// A node and everything under it: the keys "Fold everything" marks.
export function subtrees(nodes: TrajectoryNode[]): string[] {
  const { children } = treeOf(nodes)
  const out: string[] = []
  const walk = (n: TrajectoryNode): void => {
    out.push(n.key)
    for (const c of children.get(n.id) ?? []) walk(c)
  }
  for (const n of nodes) if (!n.parentId || !nodes.some((p) => p.id === n.parentId)) walk(n)
  return out
}

// Whether a node's own text matches what was typed in the search field.
export function matches(n: TrajectoryNode, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [n.title, n.detail, n.tool, n.kind].some((t) => !!t && t.toLowerCase().includes(q))
}
