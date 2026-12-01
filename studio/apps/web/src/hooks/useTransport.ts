import { useEffect, useRef, useSyncExternalStore } from 'react'
import { STEPS_PER_BAR, fmtTime } from '@shenggao/editor-core'
import { transport } from '../audio'
import { useStudio } from '../store'

/** 是否正在播放。走带状态在 React 之外,用 useSyncExternalStore 订阅。 */
export function usePlaying() {
  return useSyncExternalStore(
    (cb) => transport.subscribe(cb),
    () => transport.playing,
  )
}

/**
 * 播放位置每帧都在变,不能走 React 状态(会整页重渲染),
 * 所以在动画帧里直接改 DOM 文本。返回要挂到元素上的 ref。
 */
export function useClockText<T extends HTMLElement>(format: (step: number, total: string) => string) {
  const ref = useRef<T>(null)
  const song = useStudio((s) => s.song)
  const fmt = useRef(format)
  fmt.current = format
  useEffect(() => {
    let raf = 0
    let last = ''
    const frame = () => {
      const step = transport.getStep()
      const total = fmtTime(song.bars * STEPS_PER_BAR * transport.stepSeconds)
      const text = fmt.current(step, total)
      if (ref.current && text !== last) {
        ref.current.textContent = text
        last = text
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [song.bars, song.bpm])
  return ref
}

/** 空格键播放/暂停(焦点在输入框或按钮上时不抢键) */
export function useSpaceToggle() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      if ((e.target as HTMLElement | null)?.closest('input,button,textarea,select')) return
      e.preventDefault()
      transport.toggle()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

/** 在每个动画帧调用 cb(当前播放步数)。用于播放头这类不适合走 React 状态的高频更新。 */
export function useFrame(cb: (step: number) => void) {
  const fn = useRef(cb)
  fn.current = cb
  useEffect(() => {
    let raf = 0
    const frame = () => {
      fn.current(transport.getStep())
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])
}
