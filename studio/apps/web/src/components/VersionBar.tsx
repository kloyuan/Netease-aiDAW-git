import { useAgent } from '../agent'
import { useStudio } from '../store'

/** 底部版本树:每个版本一个按钮,点击回到该版本;回退后再修改会从它分叉 */
export function VersionBar() {
  const versions = useStudio((s) => s.versions)
  const restore = useAgent((s) => s.restoreVersion)
  return (
    <footer className="vers">
      <span>版本树</span>
      <div className="vl">
        {versions.nodes.map((v) => (
          <button key={v.id} type="button" className={'vc' + (v.id === versions.current ? ' cur' : '')} onClick={() => restore(v.id)}>
            <b>{v.id + (v.parent ? '  ← ' + v.parent : '')}</b>
            <span>{v.label}</span>
          </button>
        ))}
      </div>
    </footer>
  )
}
