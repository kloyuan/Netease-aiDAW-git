import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Intent, IntentOption, OpDraft } from '../src'

/** 从原型里取出原始 parse(意图层规则),用桩替换 handle/run,把结果归一成新实现的形状 */
const html = readFileSync(fileURLToPath(new URL('../../../../prototype/index.html', import.meta.url)), 'utf8')
const lines = html.split('\n')
const take = (prefix: string) => lines.find((x) => x.startsWith(prefix))!
const a = lines.findIndex((x) => x.startsWith('const SECRE='))
const b = lines.findIndex((x) => x.startsWith('function run('))
const parseSrc = lines.slice(a, b).join('\n')

const src = [
  take('const BARS='), take('const SECTIONS='), take('const TRACKS='), take('const ALL='), take('const STY='),
  'let sel=null;let OUT=null;',
  'const handle=(op)=>{OUT={op}};const run=(t)=>{OUT={say:t}};',
  parseSrc,
  'return {parse,setSel:s=>{sel=s},getOut:()=>{const o=OUT;OUT=null;return o}}',
].join('\n')

interface ProtoScope { a: number; b: number; tracks: string[] }
const ref = new Function(src)() as {
  parse: (t: string) => { op?: Record<string, unknown>; conf?: string; clarify?: string; nope?: string; chips?: [string, () => void][] }
  setSel: (s: ProtoScope | null) => void
  getOut: () => { op?: Record<string, unknown>; say?: string } | null
}

const normOp = (o: Record<string, unknown>): OpDraft => {
  const out: Record<string, unknown> = { op: o.op }
  const sc = o.scope as ProtoScope | undefined
  if (o.op !== 'master' && sc) out.scope = { from: sc.a, to: sc.b, tracks: sc.tracks }
  if (o.op !== 'master') out.intent = o.intent
  return out as unknown as OpDraft
}

const normOptions = (chips: [string, () => void][]): IntentOption[] =>
  chips.map(([label, fn]) => {
    ref.getOut()
    fn()
    const r = ref.getOut()!
    return r.op ? { label, op: normOp(r.op) } : { label, say: r.say }
  })

export function protoParse(text: string, sel: { from: number; to: number; tracks: string[] } | null): Intent {
  ref.setSel(sel ? { a: sel.from, b: sel.to, tracks: sel.tracks } : null)
  const r = ref.parse(text)
  if (r.op && (r.op as { op: string }).op === 'publish') return { kind: 'publish' }
  if (r.op) return { kind: 'op', op: normOp(r.op), conf: (r.conf || '高') as '高' | '中' }
  if (r.clarify) return { kind: 'clarify', text: r.clarify, options: normOptions(r.chips!) }
  return { kind: 'nope', text: r.nope!, options: normOptions(r.chips!) }
}
