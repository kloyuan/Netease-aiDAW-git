import { useUi } from '../../ui'

export function Toast() {
  const text = useUi((s) => s.toastText)
  if (!text) return null
  return <div className="toast" role="status">{text}</div>
}
