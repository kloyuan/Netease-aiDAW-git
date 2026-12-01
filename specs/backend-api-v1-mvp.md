# 声稿 · MVP 主线接口契约(v1,后端定稿稿)

> 范围:**解析 → 生成任务 → 候选试听 → 采用**。发布、登录、项目列表不在本文,见 `backend-api-draft.md`。
> 前端对应:`studio/packages/editor-core/src/backend.ts` 的 `Backend` 接口(`parse` / `generate`),新增 `HttpBackend` 实现即可,UI 不改。
> 本文字段名即线上字段名,**全部 snake_case**;前端 `GenerateResult` 里的 camelCase(`jobId`、`qcFail`)由 `HttpBackend` 自己映射。

## 0. 约定

- Base URL:`{BASE}/v1`。联调环境地址 **待后端部署后补在这里**(目前没有可访问的服务,见文末"联调")。
- 鉴权:`Authorization: Bearer <token>`,token 由原生壳经 JS Bridge 注入。SSE 用 `fetch` 流式读取(不用 `EventSource`,因为它不能带 header)。
- 请求/响应:JSON,UTF-8,时间 ISO 8601。
- **小节编号:1 起、闭区间**(`bars: [17, 24]`)。前端内部 0 起,在 `HttpBackend` 里转换。
- 错误:非 2xx 一律 `{ "code": "string", "message": "给用户看的中文" }`。前端直接展示 `message`,按 `code` 分支。

| HTTP | code | 含义 | 前端行为 |
|---|---|---|---|
| 400 | `invalid_op` | Op 校验失败(范围越界、轨道不存在等) | 展示 message |
| 401 | `unauthorized` | token 失效 | 向原生壳要新 token 后重试一次 |
| 402 | `insufficient_credits` | 余额不足 | 展示 message,不重试 |
| 404 | `not_found` | job/版本不存在 | 展示 message |
| 409 | `version_conflict` | `base_version` 不是最新(别的端已改) | 提示刷新 |
| 429 | `rate_limited` | 限流,带 `Retry-After` | 按头等待 |
| 5xx | `internal` | 服务端错误 | 提示重试;**后端保证不扣费** |

## 1. Op(线上形状)

```json
{
  "op": "regenerate",
  "scope": { "bars": [17, 24], "tracks": ["drums"] },
  "intent": { "density": 1, "hint": "更密" },
  "keep": ["tempo", "key", "outside_selection"],
  "candidates": 3,
  "source": "chat",
  "client": "app",
  "parent_version": "v4"
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `op` | `"regenerate" \| "restyle"` | MVP 只有这两个走后端;`mix`/`master` 前端本地,**不要发** |
| `scope.bars` | `[int, int]` | 1 起闭区间;`restyle` 可省略(整首) |
| `scope.tracks` | `string[]` | 取值 `drums, bass, chords, lead, vocal, pad`(以前端为准;Design.md 里的 `keys` 视为 `chords`) |
| `intent.density` | int,-2..2 | **相对当前的档位增量**(不是字符串 `"+1"`)。可省略 |
| `intent.hint` | string | 自然语言补充,≤ 50 字。可省略 |
| `intent.style` | `"pop" \| "lofi" \| "rock"` | 仅 `restyle`,必填 |
| `keep` | `string[]` | 取值 `tempo, key, outside_selection`;后端始终按这三项执行,字段仅为兼容,可忽略 |
| `candidates` | int,2..3 | 默认 3 |
| `source` | string | `chat\|timeline\|panel\|agent\|button\|clarify\|section`,仅用于埋点 |
| `client` | `"app" \| "desktop"` | 埋点 |
| `parent_version` | string | 版本 id,**后端分配**(如 `v4`) |

后端对 Op 做 schema 校验,非法返回 `400 invalid_op`。

## 2. 解析 `POST /v1/intent/parse`

对应 `Backend.parse`。

请求(`ParseRequest`):
```json
{
  "text": "把副歌的鼓弄密一点",
  "session_id": "s_8f3a",
  "context": {
    "sections": [{ "name": "副歌", "bars": [17, 24] }],
    "bars": 32,
    "selection": { "bars": [17, 24], "tracks": ["drums"] },
    "bpm": 96,
    "key": "A minor",
    "lyrics": [{ "bar": 17, "text": "路灯把影子拉得很长" }],
    "recent_ops": []
  }
}
```
- `session_id`:前端每个打开的工程生成一个,复用。后端按它保存最近几轮、澄清次数、用户记忆;**前端不回传历史**。

响应(`ParseResult`,按 `kind` 区分,与前端 `Intent` 类型一致):
```json
{ "kind": "op", "op": { "...见第 1 节..." }, "confidence": "高",
  "estimate": { "credits": 3, "eta_s": 20 } }

{ "kind": "clarify", "text": "改哪一段?",
  "options": [ { "label": "副歌", "op": { "...": "..." } }, { "label": "再说一次", "say": "..." } ] }

{ "kind": "nope", "text": "暂不支持这个操作", "options": [] }

{ "kind": "publish" }
```
- `confidence`:`"高" | "中"`。
- 选项里 `op` 与 `say` 二选一。
- `estimate` 仅 `kind:"op"` 时返回:`credits` 为预估积分(int),`eta_s` 为预计耗时秒(int)。**前端不再自己算价。**
- 延迟目标 p50 ≤ 1.5s / p95 ≤ 3s;前端 `PARSE_TIMEOUT_MS = 8000` 后放弃。同一条指令最多澄清一次,由后端保证。

## 3. 生成任务

对应 `Backend.generate`。流程:`POST /jobs` → SSE 进度(失败降级轮询)→ 拿结果;取消走 `DELETE`。

### 3.1 创建 `POST /v1/jobs`

请求头:`Idempotency-Key: <uuid>`(**必填**;同一 key 重复提交返回同一个 job,不重复扣费。前端对应 `GenerateRequest.idempotencyKey`,重试时复用)。

请求体:
```json
{ "op": { "...第 1 节..." }, "base_version": "v4" }
```
- **不接收**前端上传的整首歌快照(`base` 仅 mock 使用);后端按 `base_version` 取。
- `base_version` 不是该工程最新版本 → `409 version_conflict`。

响应 `201`:
```json
{
  "job_id": "j_01HX...",
  "status": "queued",
  "estimate": { "credits": 3, "eta_s": 20 },
  "frozen_credits": 3,
  "balance": 117,
  "events_url": "/v1/jobs/j_01HX.../events"
}
```
- 创建时**冻结**积分,`balance` 为冻结后余额。余额不足 `402`。

### 3.2 进度 SSE `GET /v1/jobs/{job_id}/events`

`Accept: text/event-stream`。事件(`event:` 行为类型,`data:` 为 JSON):

```
event: progress
data: {"status":"running","progress":0.35}

event: done
data: { ...见 3.4 结果... }

event: failed
data: {"code":"generation_failed","message":"生成失败,积分已退还","refunded":3,"balance":120}

event: canceled
data: {"refunded":3,"balance":120}
```
- `progress`:`0..1` 的 float,单调不减,至少每 2 秒一条(兼作心跳)。`status` 为 `queued | running`。
- `done` / `failed` / `canceled` 为终态,发完后服务端关闭连接。
- 支持 `Last-Event-ID` 断线续传:每个事件带 `id:`;重连后若任务已终态,直接补发终态事件。

### 3.3 轮询 `GET /v1/jobs/{job_id}`

SSE 失败(连接错误、被代理缓冲、30 秒无事件)时前端降级为轮询,**间隔 2 秒**,直到终态。

```json
{ "job_id": "j_01HX...", "status": "running", "progress": 0.35 }
```
- `status`:`queued | running | succeeded | failed | canceled`。
- `succeeded` 时同时带 3.4 的结果字段;`failed` 时带 `code`、`message`、`refunded`、`balance`。

### 3.4 结果(`done` 事件 / 轮询 `succeeded`)

```json
{
  "job_id": "j_01HX...",
  "status": "succeeded",
  "candidates": [
    {
      "id": "c1",
      "label": "A",
      "preview_url": "https://cdn.../c1_mix.mp3?sig=...",
      "stems": [
        { "track": "drums", "url": "https://cdn.../c1_drums.mp3?sig=..." }
      ],
      "timing": {
        "bpm": 96,
        "bars_start_offset_ms": 0,
        "bars": [[0, 2500], [2500, 5000]]
      }
    }
  ],
  "qc_fail": false,
  "charged": 3,
  "balance": 117
}
```
- 候选字段与前端 `Candidate` 完全一致(`id, label, preview_url, stems, timing`)。
- **试听范围**:音频只覆盖选区,外加前后各 2 小节上下文作为 lead-in/out。`timing.bars` 是**这段音频内**每小节的起止毫秒;`bars_start_offset_ms` 是选区第一小节在该音频内的偏移。前端据此在选区内循环、在同一位置 A/B 切换。
- `stems` 仅包含本次 `scope.tracks` 里的轨道;`preview_url` 是整段混合。
- URL 为签名 URL,**有效期 1 小时**,过期前端重新 `GET /v1/jobs/{id}` 可拿到新 URL。
- `qc_fail`:纯诊断。后端已内部完成重试与降级,**候选均已可用**,前端只用来显示提示。
- `charged`/`balance`:结算后的扣费与余额;前端以此更新显示。

### 3.5 取消 `DELETE /v1/jobs/{job_id}`

- 前端 `GenerateOptions.signal` abort 时调用。
- 响应 `200`:`{ "status": "canceled", "refunded": 3, "balance": 120 }`。
- 退款规则:未开始执行 → 全额退;执行中 → 退还未消耗部分(MVP 暂按全额退,后续与产品确认);已终态 → `409 job_finished`,不影响结果。
- 幂等:对已取消的 job 重复调用返回 `200`。

## 4. 采用 `POST /v1/versions`

用户点"采用 B"时调用,生成版本树的新节点。

请求头:`Idempotency-Key`。请求体:
```json
{
  "project_id": "p1",
  "parent": "v4",
  "job_id": "j_01HX...",
  "candidate_id": "c2",
  "label": "副歌 鼓(更密) · 候选 B"
}
```
响应 `201`:
```json
{ "id": "v5", "parent": "v4", "created_at": "2026-12-01T10:00:00Z" }
```
- 版本 id 由后端分配。后端存 **Op + 产物引用**(不存整首快照)。
- `parent` 不是最新版本 → `409 version_conflict`。
- 未被采用的候选保留 24 小时后清理。
- 高质量精渲染(选中后再渲染)MVP 暂不做:采用时直接使用预览产物。接口预留:响应后续可增加 `render_job_id`,前端忽略未知字段即可。

## 5. 前端映射(给 `HttpBackend` 实现者)

| 前端 `GenerateResult` | 线上字段 |
|---|---|
| `jobId` | `job_id` |
| `candidates` | `candidates`(字段同名) |
| `qcFail` | `qc_fail` |
| `charged` / `balance` | `charged` / `balance` |

- `onProgress(p)` ← SSE `progress.progress`(或轮询 `progress`)。
- `AbortSignal` abort → 立即 `DELETE /jobs/{id}`;若 abort 发生在拿到 `job_id` 之前,等 `POST /jobs` 返回后再补发 `DELETE`。
- `POST /jobs` 超时重试**必须复用同一个 `Idempotency-Key`**。

## 6. 联调

- **目前没有可访问的后端服务。** 本文是契约,不是已部署的接口。
- 后端先出一个按本文返回固定数据的 stub(含 SSE 与取消),用来让前端先联调,真实模型之后替换;stub 地址部署后补到第 0 节。
- 联调前需要音频组确认:候选音频的上下文长度(前后 2 小节)、`stems` 编码(mp3/aac)和时长上限。
