import { useUi, type Tab } from '../../ui'

const TABS: [Tab, string][] = [['sec', '段落'], ['trk', '多轨'], ['chat', '对话']]

/** 手机端顶部三个标签页。桌面端由 CSS 隐藏。 */
export function MobileTabs() {
  const tab = useUi((s) => s.tab)
  const setTab = useUi((s) => s.setTab)
  return (
    <nav className="mtabs" role="tablist">
      {TABS.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
          {label}
        </button>
      ))}
    </nav>
  )
}
