export const PlayIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M3 1.5v11a.8.8 0 0 0 1.2.7l9-5.5a.8.8 0 0 0 0-1.4l-9-5.5A.8.8 0 0 0 3 1.5z" fill="currentColor" />
  </svg>
)
export const PauseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <rect x="2" y="1" width="3.5" height="12" rx="1" fill="currentColor" />
    <rect x="8.5" y="1" width="3.5" height="12" rx="1" fill="currentColor" />
  </svg>
)
export const StopIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <rect width="12" height="12" rx="2" fill="currentColor" />
  </svg>
)
export const Knob = () => (
  <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
    <defs>
      <radialGradient id="kb" cx=".5" cy=".3" r=".8">
        <stop offset="0" stopColor="#fafafa" />
        <stop offset="1" stopColor="#b9b9bd" />
      </radialGradient>
    </defs>
    <circle cx="13" cy="13" r="12" fill="url(#kb)" />
    <circle cx="13" cy="13" r="8" fill="none" stroke="#9a9aa0" strokeWidth=".6" />
    <circle cx="13" cy="13" r="4.5" fill="none" stroke="#9a9aa0" strokeWidth=".6" />
    <circle cx="13" cy="5.5" r="2" fill="#ec6a3c" stroke="#1a1a1a" strokeWidth="1" />
  </svg>
)
