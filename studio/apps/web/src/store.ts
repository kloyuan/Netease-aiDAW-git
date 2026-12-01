import { create } from 'zustand'
import {
  checkout,
  commit,
  createDemoSong,
  createMonitor,
  createTree,
  type Mix,
  type Monitor,
  type Scope,
  type Song,
  type TrackId,
  type VersionTree,
} from '@shenggao/editor-core'

interface State {
  title: string
  song: Song
  versions: VersionTree
  credits: number
  agentOpen: boolean
  /** 静音/独奏:会话状态,不进版本树 */
  mon: Monitor
  /** 时间线上框选的范围 */
  selection: Scope | null

  restore: (id: string) => void
  /** 把当前工程存为一个新版本 */
  commitSong: (label: string) => string
  setSong: (song: Song) => void
  spend: (n: number) => void
  refund: (n: number) => void
  toggleAgent: () => void
  setMix: (id: TrackId, patch: Partial<Mix>) => void
  setMaster: (on: boolean) => void
  toggleMon: (id: TrackId, k: 'mute' | 'solo') => void
  select: (s: Scope | null) => void
}

export const useStudio = create<State>((set, get) => {
  const song = createDemoSong()
  return {
    title: '夏夜未眠',
    song,
    versions: createTree(song, '初始生成 · 流行 96 BPM'),
    credits: 120,
    agentOpen: true,
    mon: createMonitor(),
    selection: { from: 16, to: 24, tracks: ['drums', 'bass', 'keys', 'pad'] },

    restore: (id) => {
      const r = checkout(get().versions, id)
      if (r) set({ song: r.song, versions: r.tree })
    },
    commitSong: (label) => {
      const next = commit(get().versions, get().song, label)
      set({ versions: next })
      return next.current
    },
    setSong: (song) => set({ song }),
    spend: (n) => set((s) => ({ credits: s.credits - n })),
    refund: (n) => set((s) => ({ credits: s.credits + n })),
    toggleAgent: () => set((s) => ({ agentOpen: !s.agentOpen })),
    setMix: (id, patch) =>
      set((s) => ({ song: { ...s.song, mix: { ...s.song.mix, [id]: { ...s.song.mix[id], ...patch } } } })),
    setMaster: (on) => set((s) => ({ song: { ...s.song, master: on } })),
    toggleMon: (id, k) => set((s) => ({ mon: { ...s.mon, [id]: { ...s.mon[id], [k]: !s.mon[id][k] } } })),
    select: (selection) => set({ selection }),
  }
})
