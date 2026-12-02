import { create } from 'zustand'
import {
  CANDIDATE_LABELS,
  INITIAL_MEMORY,
  addMemory,
  applyCandidate,
  applyDsp,
  describeOp,
  memoryFrom,
  type Confidence,
  type IntentOption,
  type Op,
  type OpDraft,
  type OpSource,
  type Song,
  ApiError,
  type Candidate,
  PARSE_TIMEOUT_MS,
} from '@shenggao/editor-core'
import { preview, transport } from './audio'
import { backend } from './backend'
import { useStudio } from './store'
import { isMobile, useUi } from './ui'

/** 对话流里的一条内容。卡片的状态也存在这里,所以刷新界面或换成手机弹层都不会丢。 */
export type Msg =
  | { id: number; kind: 'text'; who: 'agent' | 'user'; text: string }
  | { id: number; kind: 'label'; text: string }
  | { id: number; kind: 'suggestion'; title: string; why: string; label: string; op: OpDraft; done: boolean }
  | { id: number; kind: 'options'; text: string; tone: 'ask' | 'note'; options: IntentOption[]; picked: number | null }
  | { id: number; kind: 'confirm'; op: Op; conf: Confidence; state: 'open' | 'run' | 'cancelled' }
  | { id: number; kind: 'progress'; op: Op; dur: number }
  | { id: number; kind: 'cands'; op: Op; qcFail: boolean; pick: number | null; state: 'open' | 'adopting' | 'adopted' | 'discarded'; adoptedId?: string }
  | { id: number; kind: 'dsp'; op: Op; vid: string; undone: boolean }
  | { id: number; kind: 'publish'; version: string; state: 'open' | 'done' | 'cancelled' }

type NewMsg = Msg extends infer M ? (M extends { id: number } ? Omit<M, 'id'> : never) : never

interface Pending {
  op: Op
  base: Song
  seeds: number[]
  cands: Candidate[]
  pick: number | null
  msgId: number
}

interface AgentState {
  messages: Msg[]
  memory: string[]
  /** 正在生成(等候选) */
  busy: boolean
  /** 候选音频正在下载解码 */
  loading: boolean
  /** 候选已出,等用户采用或放弃 */
  pend: Pending | null

  run: (text: string) => void
  handle: (draft: OpDraft, source: OpSource, conf: Confidence) => void
  confirm: (id: number) => void
  cancelConfirm: (id: number) => void
  pickCandidate: (id: number, i: number) => void
  adopt: (id: number) => void
  discard: (id: number) => void
  undoDsp: (id: number) => void
  runSuggestion: (id: number) => void
  pickOption: (id: number, i: number) => void
  openPublish: () => void
  confirmPublish: (id: number) => void
  cancelPublish: (id: number) => void
  restoreVersion: (id: string) => void
  undo: () => void
}

/** 手机上需要用户操作的卡片放进底部弹层;其余留在对话流里 */
/** 一次页面会话一个 id,后端据此保存对话上下文 */
const SESSION_ID = Math.random().toString(36).slice(2)

const SHEET_KINDS: Msg['kind'][] = ['options', 'confirm', 'progress', 'cands', 'dsp', 'publish']

const LOCK_TEXT = '当前还有候选没处理，请先采用或放弃。'

let nextId = 1
const mk = (m: NewMsg): Msg => ({ ...m, id: nextId++ }) as Msg

const SUGGESTIONS: { title: string; why: string; label: string; op: OpDraft }[] = [
  {
    title: '桥段的鼓和主歌几乎一样',
    why: '桥段缺少推进感，听众容易在这里跳出。',
    label: '一键执行：重生成桥段鼓（更密）',
    op: { op: 'regenerate', scope: { from: 24, to: 28, tracks: ['drums'] }, intent: { density: 1 } },
  },
  {
    title: '人声在 2–4 kHz 被键盘遮挡',
    why: '副歌的歌词听不太清。',
    label: '一键执行：人声高频 +5 dB',
    op: { op: 'mix', scope: { from: 0, to: 32, tracks: ['vocal'] }, intent: { bright: 1 } },
  },
]

export const EXAMPLES = ['副歌鼓再密一点', '人声更亮', '整首改成 lo-fi', '更好听一点']

export const useAgent = create<AgentState>((set, get) => {
  const add = (m: NewMsg) => {
    const msg = mk(m)
    set((s) => ({ messages: [...s.messages, msg] }))
    if (SHEET_KINDS.includes(msg.kind)) useUi.getState().present(msg.id)
    return msg.id
  }
  const dismiss = (id: number) => useUi.getState().dismiss(id)
  const patch = (id: number, p: Partial<Msg>) =>
    set((s) => ({ messages: s.messages.map((m) => (m.id === id ? ({ ...m, ...p } as Msg) : m)) }))
  const say = (text: string) => add({ kind: 'text', who: 'agent', text })
  /** 手机上不在对话页时,Agent 的话用提示条弹出来,免得用户错过 */
  const tell = (text: string) => {
    const id = say(text)
    if (isMobile() && useUi.getState().tab !== 'chat') useUi.getState().toast(text)
    return id
  }
  const studio = () => useStudio.getState()
  const current = () => studio().versions.current
  const locked = () => get().busy || !!get().pend

  /** 一条修改被接受后,把能学到的偏好记下来并告诉用户 */
  const learn = (op: Op) => {
    const m = memoryFrom(op)
    if (!m) return
    const r = addMemory(get().memory, m)
    if (!r.added) return
    set({ memory: r.list })
    say(`结果回流：已记住“${m}”，之后的建议会参考。`)
  }

  const dsp = (op: Op) => {
    const next = applyDsp(studio().song, op)
    studio().setSong(next)
    const vid = studio().commitSong(describeOp(next, op))
    const id = add({ kind: 'dsp', op, vid, undone: false })
    learn(op)
    setTimeout(() => dismiss(id), 3200)
  }

  const exec = (op: Op) => {
    set({ busy: true })
    const dur = op.op === 'restyle' ? 2200 : 1400
    const progressId = add({ kind: 'progress', op, dur })
    const base = studio().song
    backend
      .generate({ op, base_version: current(), base })
      .then(({ candidates, qcFail }) => {
        const seeds = candidates.map((c) => c.seed ?? 0)
        set((s) => ({ messages: s.messages.filter((m) => m.id !== progressId), busy: false }))
        const msgId = add({ kind: 'cands', op, qcFail, pick: null, state: 'open' })
        set({ pend: { op, base, seeds, cands: candidates, pick: null, msgId } })
        if (isMobile()) useUi.getState().toast('3 个候选已就绪')
      })
      .catch((e: unknown) => {
        // 生成失败:解锁,让用户可以重试
        set((s) => ({ messages: s.messages.filter((m) => m.id !== progressId), busy: false }))
        tell(e instanceof ApiError ? e.message : '生成失败，请重试。')
      })
  }

  const handle: AgentState['handle'] = (draft, source, conf) => {
    if (locked()) return void tell(LOCK_TEXT)
    const op = { ...draft, source, parent: current() } as Op
    if (op.op === 'mix' || op.op === 'master') return dsp(op)
    studio().select({ from: op.scope.from, to: op.scope.to, tracks: [...op.scope.tracks] })
    add({ kind: 'confirm', op, conf, state: 'open' })
  }

  return {
    messages: [
      mk({ kind: 'text', who: 'agent', text: '《夏夜未眠》v1 已生成：流行，96 BPM，A 小调，32 小节。直接说想改哪里，或者先选中一段。' }),
      mk({ kind: 'label', text: 'Agent 建议' }),
      ...SUGGESTIONS.map((s) => mk({ kind: 'suggestion', ...s, done: false })),
    ],
    memory: INITIAL_MEMORY,
    busy: false,
    loading: false,
    pend: null,

    run: (text) => {
      add({ kind: 'text', who: 'user', text })
      if (locked()) return void tell(LOCK_TEXT)
      const st = studio()
      set({ busy: true })
      const ac = new AbortController()
      const timer = setTimeout(() => ac.abort(), PARSE_TIMEOUT_MS)
      backend
        .parse(
          {
            text,
            session_id: SESSION_ID,
            context: {
              sections: st.song.sections,
              bars: st.song.bars,
              selection: st.selection,
              bpm: st.song.bpm,
              key: 'A minor',
              lyrics: st.song.lyrics,
            },
          },
          ac.signal,
        )
        .then((r) => {
          clearTimeout(timer)
          set({ busy: false })
          if (r.kind === 'op') handle(r.op, 'chat', r.conf)
          else if (r.kind === 'publish') get().openPublish()
          else if (r.kind === 'clarify') add({ kind: 'options', text: r.text, tone: 'ask', options: r.options, picked: null })
          else add({ kind: 'options', text: r.text, tone: 'note', options: r.options, picked: null })
        })
        .catch((e: unknown) => {
          clearTimeout(timer)
          set({ busy: false })
          tell(ac.signal.aborted ? '解析超时了，请重试。' : e instanceof ApiError ? e.message : '没能理解这句话，请再说一次。')
        })
    },

    handle,

    confirm: (id) => {
      const m = get().messages.find((x) => x.id === id)
      if (m?.kind !== 'confirm' || m.state !== 'open') return
      patch(id, { state: 'run' })
      exec(m.op)
    },
    cancelConfirm: (id) => {
      patch(id, { state: 'cancelled' })
      dismiss(id)
      tell('已取消，没有改动。')
    },

    pickCandidate: (id, i) => {
      const p = get().pend
      const m = get().messages.find((x) => x.id === id)
      if (!p || p.msgId !== id || m?.kind !== 'cands' || m.state !== 'open') return
      set({ pend: { ...p, pick: i } })
      patch(id, { pick: i })
      const cand = p.cands[i]
      const scope = p.op.op === 'master' ? null : p.op.scope
      if (cand?.preview_url) {
        // 真实后端:候选是音频,在选区里循环;切换时保持在循环里的同一位置
        transport.pause()
        set({ loading: true })
        const barCount = scope ? scope.to - scope.from : p.base.bars
        preview
          .play(cand, barCount)
          .catch((e: unknown) => tell(e instanceof Error ? e.message : '候选音频加载失败，请重试。'))
          .finally(() => set({ loading: false }))
        return
      }
      studio().setSong(applyCandidate(p.base, p.op, p.seeds[i]!))
      // 在原位置循环试听这一段(restyle 则是整首)
      if (scope) {
        transport.setLoop(scope.from, scope.to)
        transport.play(scope.from * 16)
      }
    },

    adopt: (id) => {
      const p = get().pend
      const m = get().messages.find((x) => x.id === id)
      if (!p || p.pick === null || m?.kind !== 'cands' || m.state !== 'open') return
      patch(id, { state: 'adopting' })
      preview.stop()
      setTimeout(() => {
        set({ pend: null })
        transport.setLoop(0, studio().song.bars)
        const label = CANDIDATE_LABELS[p.pick!]!
        const vid = studio().commitSong(describeOp(studio().song, p.op) + ' · 候选 ' + label)
        patch(id, { state: 'adopted', adoptedId: vid })
        learn(p.op)
        setTimeout(() => dismiss(id), 900)
      }, 700)
    },

    discard: (id) => {
      const p = get().pend
      const m = get().messages.find((x) => x.id === id)
      if (!p || m?.kind !== 'cands' || m.state !== 'open') return
      preview.stop()
      studio().setSong(p.base)
      set({ pend: null })
      transport.setLoop(0, p.base.bars)
      patch(id, { state: 'discarded' })
      dismiss(id)
      tell(`已放弃候选，保持 ${current()}。`)
    },

    undoDsp: (id) => {
      const m = get().messages.find((x) => x.id === id)
      if (m?.kind !== 'dsp' || m.undone) return
      patch(id, { undone: true })
      dismiss(id)
      const parent = studio().versions.nodes.find((n) => n.id === m.vid)?.parent
      if (parent) get().restoreVersion(parent)
    },

    runSuggestion: (id) => {
      const m = get().messages.find((x) => x.id === id)
      if (m?.kind !== 'suggestion' || m.done) return
      if (locked()) return void tell(LOCK_TEXT)
      patch(id, { done: true })
      handle(m.op, 'agent', '高')
    },

    pickOption: (id, i) => {
      const m = get().messages.find((x) => x.id === id)
      if (m?.kind !== 'options' || m.picked !== null) return
      patch(id, { picked: i })
      dismiss(id)
      const o = m.options[i]!
      if (o.op) handle(o.op, 'clarify', '高')
      else if (o.say) get().run(o.say)
    },

    openPublish: () => {
      if (locked()) return void tell(LOCK_TEXT)
      add({ kind: 'publish', version: current(), state: 'open' })
    },
    confirmPublish: (id) => {
      patch(id, { state: 'done' })
      dismiss(id)
      backend
        .publish(current())
        .then((r) =>
          tell(
            r.ok
              ? (r.message ?? '已发布。') + '真实流程会在 7 天后把播放、完播和跳出点数据回流给 Agent，用来调整下一首的建议。'
              : `发布失败：${r.message ?? '请稍后再试'}`,
          ),
        )
        .catch(() => tell('发布失败，请稍后再试。'))
    },
    cancelPublish: (id) => {
      patch(id, { state: 'cancelled' })
      dismiss(id)
    },

    restoreVersion: (id) => {
      if (locked()) return void tell('请先采用或放弃当前候选。')
      if (id === current() || !studio().versions.nodes.some((n) => n.id === id)) return
      studio().restore(id)
      tell(`已回到 ${id}。接下来的修改会从这里分出新版本。`)
    },
    undo: () => {
      const { versions } = studio()
      const parent = versions.nodes.find((n) => n.id === versions.current)?.parent
      if (parent) get().restoreVersion(parent)
    },
  }
})

/** 有候选在生成或等待处理时,时间线选区、版本回退都要锁住 */
export const useLocked = () => useAgent((s) => s.busy || !!s.pend)
