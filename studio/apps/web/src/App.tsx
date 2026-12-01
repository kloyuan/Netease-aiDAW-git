import { AudioCheck } from './AudioCheck'
import { TopBar } from './components/TopBar'
import { useSpaceToggle } from './hooks/useTransport'

// ?audiocheck 打开 Web Audio 验证页(开发用)
const debugAudio = new URLSearchParams(location.search).has('audiocheck') || new URLSearchParams(location.search).has('selftest')

export function App() {
  useSpaceToggle()
  return (
    <div className="app">
      <TopBar />
      <main style={{ overflow: 'auto' }}>{debugAudio ? <AudioCheck /> : <p style={{ padding: 24, color: 'var(--mute)' }}>时间线在阶段 3 接入</p>}</main>
    </div>
  )
}
