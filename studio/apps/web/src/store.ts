import { create } from 'zustand'
import { createTree, checkout, createDemoSong, type Mix, type Song, type TrackId, type VersionTree } from '@shenggao/editor-core'

interface State {
  title: string
  song: Song
  versions: VersionTree
  credits: number
  agentOpen: boolean
  restore: (id: string) => void
  undo: () => void
  toggleAgent: () => void
  setMix: (id: TrackId, patch: Partial<Mix>) => void
  setMaster: (on: boolean) => void
}

export const useStudio = create<State>((set, get) => {
  const song = createDemoSong()
  return {
    title: '夏夜未眠',
    song,
    versions: createTree(song, '初始生成 · 流行 96 BPM'),
    credits: 120,
    agentOpen: true,
    restore: (id) => {
      const r = checkout(get().versions, id)
      if (r) set({ song: r.song, versions: r.tree })
    },
    undo: () => {
      const { versions } = get()
      const parent = versions.nodes.find((n) => n.id === versions.current)?.parent
      if (parent) get().restore(parent)
    },
    toggleAgent: () => set((s) => ({ agentOpen: !s.agentOpen })),
    setMix: (id, patch) =>
      set((s) => ({ song: { ...s.song, mix: { ...s.song.mix, [id]: { ...s.song.mix[id], ...patch } } } })),
    setMaster: (on) => set((s) => ({ song: { ...s.song, master: on } })),
  }
})
