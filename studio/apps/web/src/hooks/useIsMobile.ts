import { useSyncExternalStore } from 'react'
import { mqMobile } from '../ui'

export function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      mqMobile.addEventListener('change', cb)
      return () => mqMobile.removeEventListener('change', cb)
    },
    () => mqMobile.matches,
  )
}
