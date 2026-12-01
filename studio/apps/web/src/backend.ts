import { MockBackend, type Backend } from '@shenggao/editor-core'

/** 全局唯一的后端。接入真实接口时,在这里换成 HttpBackend。 */
export const backend: Backend = new MockBackend()
