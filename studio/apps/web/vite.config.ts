import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 目标先保守,待确认网易云 App / PC 客户端 WebView 内核版本后再调整
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2019' },
})
