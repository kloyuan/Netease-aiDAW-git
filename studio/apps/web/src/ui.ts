import { create } from 'zustand'
import type { TrackId } from '@shenggao/editor-core'

/** 手机布局的断点,与 styles/mobile.css 里的 max-width 保持一致 */
export const mqMobile = window.matchMedia('(max-width:760px)')
export const isMobile = () => mqMobile.matches

export type Tab = 'sec' | 'trk' | 'chat'

interface UiState {
  /** 手机端当前标签页(桌面端忽略) */
  tab: Tab
  /** 手机端段落卡片选区默认不含人声,用户改过之后记住 */
  mobileTracks: TrackId[]
  /** 正在底部弹层里展示的消息 id */
  sheetId: number | null
  toastText: string | null

  setTab: (t: Tab) => void
  setMobileTracks: (t: TrackId[]) => void
  /** 把一张卡片放进弹层(手机)。桌面端不显示弹层,卡片始终在对话流里。 */
  present: (id: number) => void
  /** 收起弹层;只有当前弹层就是这张卡片时才生效 */
  dismiss: (id?: number) => void
  toast: (text: string) => void
}

let toastTimer: ReturnType<typeof setTimeout> | undefined

export const useUi = create<UiState>((set, get) => ({
  tab: 'sec',
  mobileTracks: ['drums', 'bass', 'keys', 'pad'],
  sheetId: null,
  toastText: null,

  setTab: (tab) => set({ tab }),
  setMobileTracks: (mobileTracks) => set({ mobileTracks }),
  present: (id) => set({ sheetId: id }),
  dismiss: (id) => {
    if (id === undefined || get().sheetId === id) set({ sheetId: null })
  },
  toast: (text) => {
    set({ toastText: text })
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => set({ toastText: null }), 2800)
  },
}))

// 从手机宽度切回桌面时,收起弹层(桌面端卡片都在对话流里)
mqMobile.addEventListener('change', () => {
  if (!mqMobile.matches) useUi.getState().dismiss()
})
