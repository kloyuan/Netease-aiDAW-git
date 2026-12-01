import { create } from 'zustand'
import { createTree, checkout, createDemoSong, type Song, type VersionTree } from '@shenggao/editor-core'

interface State {
  song: Song
  versions: VersionTree
  restore: (id: string) => void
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
  }
})
