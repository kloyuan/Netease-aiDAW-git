import { AudioEngine, PreviewPlayer, Transport } from '@shenggao/editor-core'
import { useStudio } from './store'

/** 全局唯一的音频引擎和走带。AudioContext 要等第一次点击才会真正创建。 */
export const engine = new AudioEngine()
export const transport = new Transport(engine, () => useStudio.getState().song)

export const syncMix = () => {
  const { song, mon } = useStudio.getState()
  engine.applyMix(song, mon)
}

// 混音参数、母带、静音独奏任何一个变了,都立刻同步到音频总线
useStudio.subscribe((s, prev) => {
  if (s.song.mix !== prev.song.mix || s.song.master !== prev.song.master || s.mon !== prev.mon) syncMix()
})

/** 候选音频试听(后端返回的分轨/混合音频),和走带互斥:谁开始播,另一个就停 */
export const preview = new PreviewPlayer(engine)
transport.subscribe(() => {
  if (transport.playing) preview.stop()
})
