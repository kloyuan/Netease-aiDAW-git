import { HttpBackend, MockBackend, type Backend } from '@shenggao/editor-core'

/**
 * 全局唯一的后端。
 * 配了 VITE_API_BASE 就走真实接口(契约见 specs/backend-api-v1-mvp.md),没配就用本地 mock。
 * token 由原生壳经 JS Bridge 注入;桥接就绪前先留空(见 TODO)。
 */
const base = import.meta.env.VITE_API_BASE as string | undefined

export const backend: Backend = base
  ? new HttpBackend({
      baseUrl: base,
      client: window.matchMedia('(max-width: 760px)').matches ? 'app' : 'desktop',
      // TODO: 接入 JS Bridge 后,从原生壳取 token / 请求刷新
      getToken: () => (import.meta.env.VITE_API_TOKEN as string | undefined) ?? null,
    })
  : new MockBackend()
