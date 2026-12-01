import { TRACK_NAME, describeScope } from '@shenggao/editor-core'
import { useStudio } from '../../store'

/** 时间线上方的选区说明条。重生成等操作按钮在阶段 4(Agent)接入。 */
export function SelBar() {
  const song = useStudio((s) => s.song)
  const sel = useStudio((s) => s.selection)
  const select = useStudio((s) => s.select)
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
      {sel && (
        <button type="button" className="btn sm" onClick={() => select(null)}>
          取消
        </button>
      )}
    </div>
  )
}
