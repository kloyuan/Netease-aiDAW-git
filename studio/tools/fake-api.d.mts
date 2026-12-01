export interface FakeApiOptions {
  token?: string
  jobMs?: number
  sse?: 'normal' | 'off' | 'silent'
  rateLimitOnce?: boolean
  port?: number
}
export interface FakeRequest {
  method: string
  path: string
  headers: Record<string, string | undefined>
  body?: any
}
export function createFakeApi(opts?: FakeApiOptions): Promise<{
  url: string
  requests: FakeRequest[]
  jobs: Map<string, unknown>
  close: () => Promise<void>
}>
