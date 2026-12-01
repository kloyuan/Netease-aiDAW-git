import { parseIntent, type Intent, type IntentContext } from './intent'
import { makeCandidateSeeds } from './candidates'
import type { Op, Song } from './types'

/**
 * 前端对后端的全部依赖都收在这里。
 * 现在只有下面的 MockBackend;后端接口定下来后,新写一个 HttpBackend 实现 Backend 即可,
 * UI 和 Agent 逻辑不用改。
 */

export interface GenerateRequest {
  op: Op
  /** 发起生成时的整首歌,后端可据此取上下文 */
  base: Song
}

export interface GenerateResult {
  /** 3 个候选。目前用种子表示;接真实模型后会换成音频/音符数据 */
  seeds: number[]
  /** 质检未通过(只是提示用户,不影响试听) */
  qcFail: boolean
}

export interface PublishResult {
  ok: boolean
  /** 失败原因,展示给用户 */
  message?: string
}

export interface Backend {
  /** 把用户的话解析成操作。现在是本地规则;接 LLM 后换成远程调用 */
  parse(text: string, ctx: IntentContext, signal?: AbortSignal): Promise<Intent>
  /** 生成候选(耗时操作) */
  generate(req: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult>
  /** 把某个版本发布出去 */
  publish(version: string, signal?: AbortSignal): Promise<PublishResult>
}

export interface MockOptions {
  /** 乘在所有延迟上,测试里设 0 */
  latencyScale?: number
  rand?: () => number
  /** 质检失败概率 */
  qcFailRate?: number
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new DOMException('aborted', 'AbortError'))
    })
  })

/** 离线演示用的假后端,行为和原型一致 */
export class MockBackend implements Backend {
  constructor(private opts: MockOptions = {}) {}
  private scale = () => this.opts.latencyScale ?? 1

  async parse(text: string, ctx: IntentContext): Promise<Intent> {
    return parseIntent(text, ctx)
  }

  async generate(req: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult> {
    await wait((req.op.op === 'restyle' ? 2200 : 1400) * this.scale(), signal)
    const rand = this.opts.rand ?? Math.random
    return { seeds: makeCandidateSeeds(rand), qcFail: rand() < (this.opts.qcFailRate ?? 0.45) }
  }

  async publish(_version: string, signal?: AbortSignal): Promise<PublishResult> {
    await wait(300 * this.scale(), signal)
    return { ok: true, message: '演示环境不会真正发布。' }
  }
}
