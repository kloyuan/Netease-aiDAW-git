import { AudioCheck } from './AudioCheck'
import { AgentPanel } from './components/agent/AgentPanel'
import { VersionBar } from './components/VersionBar'
import { SelBar } from './components/timeline/SelBar'
import { Timeline } from './components/timeline/Timeline'
import { TopBar } from './components/TopBar'
import { useSpaceToggle } from './hooks/useTransport'
import { useStudio } from './store'

// ?audiocheck 打开 Web Audio 验证页(开发用)
const q = new URLSearchParams(location.search)
const debugAudio = q.has('audiocheck') || q.has('selftest')

export function App() {
  useSpaceToggle()
  const agentOpen = useStudio((s) => s.agentOpen)
  return (
    <div className="app">
      <TopBar />
      {debugAudio ? (
        <main style={{ overflow: 'auto' }}>
          <AudioCheck />
        </main>
      ) : (
        <div className="work" data-ag={agentOpen ? 'open' : 'closed'}>
          <section className="ed">
            <SelBar />
            <Timeline />
          </section>
          <AgentPanel />
        </div>
      )}
      {!debugAudio && <VersionBar />}
    </div>
  )
}
