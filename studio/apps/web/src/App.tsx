import { TRACKS } from '@shenggao/editor-core'
import { useStudio } from './store'

// 占位外壳:验证 monorepo 联通(editor-core → store → UI)。后续按组件逐步迁移原型。
export function App() {
  const song = useStudio((s) => s.song)
  const versions = useStudio((s) => s.versions)
  return (
    <main style={{ padding: 24 }}>
      <h1 style={{ font: '800 19px var(--display)' }}>声稿 · 夏夜未眠</h1>
      <p style={{ font: '500 12px var(--mono)', color: 'var(--mute)' }}>
        {song.bpm} BPM · {song.bars} 小节 · 当前版本 {versions.current}
      </p>
      <ul>
        {TRACKS.map((t) => (
          <li key={t.id} style={{ color: `var(--t-${t.id})` }}>
            {t.name}
          </li>
        ))}
      </ul>
    </main>
  )
}
