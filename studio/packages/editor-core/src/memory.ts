import { STYLES } from './constants'
import type { Op } from './types'

export const INITIAL_MEMORY = ['不喜欢电子鼓', '偏好人声靠前']
const MAX_MEMORY = 5

/** 一次被接受的修改里能学到什么偏好。没有可学的返回 null。 */
export function memoryFrom(op: Op): string | null {
  if (op.op === 'regenerate') {
    const d = op.intent.density ?? 0
    if (d > 0 && op.scope.tracks.includes('drums')) return '接受更密的鼓型'
    if (d < 0) return '偏好更简的编曲'
  }
  if (op.op === 'restyle') return '试过 ' + STYLES[op.intent.style].name + ' 风格'
  if (op.op === 'mix' && (op.intent.bright ?? 0) > 0 && op.scope.tracks.includes('vocal')) return '人声偏亮'
  return null
}

/** 加入一条记忆:已有则不重复,最多保留 5 条(挤掉最早的)。返回新列表和是否新增。 */
export function addMemory(list: string[], m: string): { list: string[]; added: boolean } {
  if (list.includes(m)) return { list, added: false }
  const next = [...list, m]
  if (next.length > MAX_MEMORY) next.shift()
  return { list: next, added: true }
}
