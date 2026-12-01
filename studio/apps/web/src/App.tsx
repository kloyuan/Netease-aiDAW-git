import { AudioCheck } from './AudioCheck'
import { AgentPanel } from './components/agent/AgentPanel'
import { MiniPlayer } from './components/mobile/MiniPlayer'
import { MobileTabs } from './components/mobile/MobileTabs'
import { SectionCards } from './components/mobile/SectionCards'
import { Sheet } from './components/mobile/Sheet'
import { Toast } from './components/mobile/Toast'
import { SelBar } from './components/timeline/SelBar'
import { Timeline } from './components/timeline/Timeline'
import { TopBar } from './components/TopBar'
import { VersionBar } from './components/VersionBar'
import { useSpaceToggle } from './hooks/useTransport'
import { useStudio } from './store'
import { useUi } from './ui'

// ?audiocheck 打开 Web Audio 验证页(开发用)
const q = new URLSearchParams(location.search)
const debugAudio = q.has('audiocheck') || q.has('selftest')

export function App() {
  useSpaceToggle()
  const agentOpen = useStudio((s) => s.agentOpen)
  const tab = useUi((s) => s.tab)
  return (
    <div className="app" data-tab={tab}>
      <TopBar />
      {debugAudio ? (
        <main style={{ overflow: 'auto' }}>
          <AudioCheck />
        </main>
      ) : (
        <>
          <MobileTabs />
          <div className="work" data-ag={agentOpen ? 'open' : 'closed'}>
            <section className="mob">
              <MiniPlayer />
              <SectionCards />
            </section>
            <section className="ed">
              <SelBar />
              <Timeline />
            </section>
            <AgentPanel />
          </div>
          <VersionBar />
          <Sheet />
          <Toast />
        </>
      )}
    </div>
  )
}
