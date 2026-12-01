import { create } from 'zustand'
import { createTree, checkout, createDemoSong, type Mix, type Song, type TrackId, type VersionTree } from '@shenggao/editor-core'

interface State {
  song: Song
  versions: VersionTree
  restore: (id: string) => void
  setMix: (id: TrackId, patch: Partial<Mix>) => void
  setMaster: (on: boolean) => void
}

export const useStudio = create<State>((set, get) => {
  const song = createDemoSong()
  return {
    song,
    versions: createTree(song),
    restore: (id) => {
      const r = checkout(get().versions, id)
      if (r) set({ song: r.song, versions: r.tree })
    },
    setMix: (id, patch) =>
      set((s) => ({ song: { ...s.song, mix: { ...s.song.mix, [id]: { ...s.song.mix[id], ...patch } } } })),
    setMaster: (on) => set((s) => ({ song: { ...s.song, master: on } })),
  }
})
