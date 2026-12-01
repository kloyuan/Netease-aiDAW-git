export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
export const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12)
export const fmtTime = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
