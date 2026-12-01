import { fmtTime } from '@shenggao/editor-core'
import { transport } from '../audio'
import { useClockText, usePlaying } from '../hooks/useTransport'
import { PauseIcon, PlayIcon, StopIcon } from './Icons'

export function Transport() {
  const playing = usePlaying()
  const clock = useClockText<HTMLSpanElement>((step, total) => {
    return `${fmtTime(step * transport.stepSeconds)} / ${total} · 第 ${(step >> 4) + 1} 小节`
  })
  return (
    <div className="trans">
      <button className="play" type="button" aria-label={playing ? '暂停' : '播放'} onClick={() => transport.toggle()}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <button className="ibtn" type="button" aria-label="回到开头" onClick={() => transport.stop()}>
        <StopIcon />
      </button>
      <span className="lcd clock" ref={clock}>0:00</span>
    </div>
  )
}
