import { AudioEngine, Transport, createMonitor } from '@shenggao/editor-core'
import { useStudio } from './store'

/** 全局唯一的音频引擎和走带。AudioContext 要等第一次点击才会真正创建。 */
export const engine = new AudioEngine()
export const monitor = createMonitor()
export const transport = new Transport(engine, () => useStudio.getState().song)

export const syncMix = () => engine.applyMix(useStudio.getState().song, monitor)
