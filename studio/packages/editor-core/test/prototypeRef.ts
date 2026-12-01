import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * 从原型 prototype/index.html 里取出原始的纯逻辑代码并执行,作为对照基准。
 * 这样迁移后的实现是否与原型逐项等价,不靠人眼判断。
 */
const html = readFileSync(fileURLToPath(new URL('../../../../prototype/index.html', import.meta.url)), 'utf8')
const lines = html.split('\n')

const take = (prefix: string) => {
  const l = lines.find((x) => x.startsWith(prefix))
  if (!l) throw new Error('prototype line not found: ' + prefix)
  return l
}
const takeBlock = (startPrefix: string, endIncludes: string) => {
  const a = lines.findIndex((x) => x.startsWith(startPrefix))
  const b = lines.findIndex((x, i) => i >= a && x.includes(endIncludes))
  if (a < 0 || b < 0) throw new Error('prototype block not found: ' + startPrefix)
  return lines.slice(a, b + 1).join('\n')
}

const src = [
  take('const BARS='),
  take('const SECTIONS='),
  take('const TRACKS='),
  take('const ALL='),
  take('const STY='),
  take('const BASED='),
  take('const CH='),
  take('const PENT='),
  take('const secOf='),
  take('const clamp='),
  take('function rng('),
  take('function initSong('),
  'const cache=new Map();',
  takeBlock('function gen(', 'cache.set(k,o);return o}'),
  take('function amps('),
  take('function cost('),
  'return {BARS,SECTIONS,initSong,gen,amps,cost,rng}',
].join('\n')

interface ProtoCell { s: number; d: number }
export interface ProtoNote { st: number; len: number; p: number | string; v: number }
export const proto = new Function(src)() as {
  BARS: number
  initSong: () => { style: string; bpm: number; tracks: Record<string, ProtoCell[]>; mix: Record<string, { vol: number; bright: number }> }
  gen: (id: string, b: number, c: ProtoCell, style: string) => ProtoNote[]
  amps: (id: string, b: number, c: ProtoCell, style: string) => Float32Array
  cost: (op: unknown) => number
  rng: (a: number) => () => number
}
