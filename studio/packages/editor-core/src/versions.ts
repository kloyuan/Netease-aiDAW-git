import type { Song, VersionNode } from './types'

/** 版本树:每次提交产生一个节点;回退后再提交会从该节点分叉。 */
export interface VersionTree {
  nodes: VersionNode[]
  current: string
}

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))

export function createTree(initial: Song, label = '初始版本'): VersionTree {
  return { nodes: [{ id: 'v1', parent: null, label, snapshot: clone(initial) }], current: 'v1' }
}

export function commit(tree: VersionTree, song: Song, label: string): VersionTree {
  const id = 'v' + (tree.nodes.length + 1)
  const node: VersionNode = { id, parent: tree.current, label, snapshot: clone(song) }
  return { nodes: [...tree.nodes, node], current: id }
}

export function checkout(tree: VersionTree, id: string): { tree: VersionTree; song: Song } | null {
  const n = tree.nodes.find((x) => x.id === id)
  if (!n) return null
  return { tree: { ...tree, current: id }, song: clone(n.snapshot) }
}
