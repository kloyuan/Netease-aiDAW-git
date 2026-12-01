import { STEPS_PER_BAR, barAmps, type Song, type TrackId } from '@shenggao/editor-core'

/** 画一条轨道的波形(每个 16 分音符一根竖条)和每 4 小节的网格线。纯函数,便于单独验证。 */
export function drawLane(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  id: TrackId,
  song: Pick<Song, 'bars' | 'style'> & { cells: Song['tracks'][TrackId] },
  colors: { line: string; track: string },
) {
  const { bars, style, cells } = song
  g.fillStyle = colors.line
  for (let b = 4; b < bars; b += 4) g.fillRect(Math.round((b / bars) * W), 0, 1, H)

  const sw = W / (bars * STEPS_PER_BAR)
  g.fillStyle = colors.track
  for (let b = 0; b < bars; b++) {
    const cell = cells[b]!
    if (cell.density < 0) {
      // 该小节没有内容:画一条淡的中线
      g.globalAlpha = 0.35
      g.fillRect(b * STEPS_PER_BAR * sw, H / 2, STEPS_PER_BAR * sw, 1)
      g.globalAlpha = 1
      continue
    }
    const a = barAmps(id, b, cell, style)
    for (let i = 0; i < STEPS_PER_BAR; i++) {
      const h = Math.max(1, a[i]! * (H - 16))
      g.fillRect((b * STEPS_PER_BAR + i) * sw, (H - h) / 2, Math.max(1, sw - 0.6), h)
    }
  }
}
