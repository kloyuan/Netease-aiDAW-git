import { useAgent } from '../../agent'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useUi } from '../../ui'
import { Message } from '../agent/Message'

/** 手机端的底部弹层:需要用户操作的卡片(确认、候选、发布…)放这里,收起后回到对话流 */
export function Sheet() {
  const mobile = useIsMobile()
  const sheetId = useUi((s) => s.sheetId)
  const dismiss = useUi((s) => s.dismiss)
  const msg = useAgent((s) => s.messages.find((m) => m.id === sheetId))
  if (!mobile || !msg) return null
  return (
    <>
      <div className="scrim" onClick={() => dismiss()} />
      <div className="sheet" role="dialog" aria-label="操作">
        <div className="shh">
          <span />
          <button className="ibtn" type="button" aria-label="收起" onClick={() => dismiss()}>✕</button>
        </div>
        <Message m={msg} />
      </div>
    </>
  )
}
