import { TRACK_NAME, describeScope } from '@shenggao/editor-core'
import { useAgent, useLocked } from '../../agent'
import { useStudio } from '../../store'

/** 时间线上方的选区说明条:显示选了什么,并提供对选区的操作 */
export function SelBar() {
  const song = useStudio((s) => s.song)
  const sel = useStudio((s) => s.selection)
  const select = useStudio((s) => s.select)
  const handle = useAgent((s) => s.handle)
  const locked = useLocked()

  const regen = (density: number) => {
    if (sel) handle({ op: 'regenerate', scope: { ...sel, tracks: [...sel.tracks] }, intent: { density } }, 'timeline', '高')
  }

  return (
    <div className="selbar">
      <div className="txt">
        {sel ? (
          <>
            已选 <b>{describeScope(song, sel)}</b> · {sel.tracks.map((t) => TRACK_NAME[t]).join('、')}
          </>
        ) : (
          '在轨道上拖动框选，或点段落、歌词选中一段，再让 AI 局部重生成'
        )}
      </div>
      {sel && !locked && (
        <>
          <button type="button" className="btn sm pri" onClick={() => regen(0)}>重生成 ×3</button>
          <button type="button" className="btn sm" onClick={() => regen(1)}>更密</button>
          <button type="button" className="btn sm" onClick={() => regen(-1)}>更简</button>
          <button type="button" className="btn sm" onClick={() => select(null)}>取消</button>
        </>
      )}
    </div>
  )
}
