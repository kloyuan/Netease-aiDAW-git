import { create } from 'zustand'
import { createTree, checkout, type Song, type VersionTree } from '@shenggao/editor-core'
import { initSong } from './demoSong'

interface State {
  song: Song
  versions: VersionTree
  restore: (id: string) => void
}

export const useStudio = create<State>((set, get) => {
  const song = initSong()
  return {
    song,
    versions: createTree(song),
    restore: (id) => {
      const r = checkout(get().versions, id)
      if (r) set({ song: r.song, versions: r.tree })
    },
  }
})
