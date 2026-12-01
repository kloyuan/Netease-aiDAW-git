import { memo, useEffect, useRef } from 'react'
import type { Cell, StyleId, TrackId } from '@shenggao/editor-core'
import { drawLane } from './drawLane'

interface Props {
  id: TrackId
  cells: Cell[]
  bars: number
  style: StyleId
}

/**
 * 一条轨道的波形画布。只在这条轨道的内容、风格或尺寸变化时重画。
 * 按设备像素比绘制,保证高分屏清晰。
 */
export const LaneCanvas = memo(function LaneCanvas({ id, cells, bars, style }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const draw = () => {
      const W = cv.clientWidth
      const H = cv.clientHeight
      if (!W || !H) return
      const dpr = window.devicePixelRatio || 1
      cv.width = Math.round(W * dpr)
      cv.height = Math.round(H * dpr)
      const g = cv.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, W, H)
      const css = getComputedStyle(document.documentElement)
      drawLane(g, W, H, id, { bars, style, cells }, {
        line: css.getPropertyValue('--line').trim(),
        track: css.getPropertyValue(`--t-${id}`).trim(),
      })
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(cv)
    return () => ro.disconnect()
  }, [id, cells, bars, style])

  return <canvas ref={ref} aria-hidden="true" />
})
