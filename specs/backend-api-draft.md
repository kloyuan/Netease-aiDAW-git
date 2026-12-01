# 声稿 · 前后端接口约定(v1,后端已回复)

> v0 草案里的 5 个待定项,后端已给出结论,下面「§0 已确认」汇总。后文各接口小节里的旧示例以 §0 为准,仍标【待定】的才是未决。
> 前端所有后端调用集中在 `studio/packages/editor-core/src/backend.ts` 的 `Backend` 接口;现在是 `MockBackend`,接口细节确认后新增 `HttpBackend` 即可,UI 不改。

## MVP 范围(产品决定)

**MVP 不做充值、积分、账户信息,只要把模型跑通。** 前端已去掉顶栏积分、确认卡上的"约 N 积分"、扣费/退费逻辑。
因此下面所有积分相关内容(`estimate.credits`、`charged`、`balance`、冻结/结算/退款)**MVP 阶段后端可以不返回、前端也不读**;`estimate.eta_s`(预计耗时)可保留用于进度提示。登录、项目列表同样后置;MVP 先用一个固定/匿名会话跑通 `parse → jobs → 候选试听 → 采用`。

## 0. 已确认(来自后端)

| 项 | 结论 |
|---|---|
| 候选数据 | 分轨音频 + 小节对齐时间。每个候选:`preview_url`(低码率混合)+ `stems[]`(每轨 URL)+ `timing`(bpm、`bars_start_offset_ms`、每小节起止毫秒)。手机只拉 `preview_url`;不返回 MIDI/音符(V2 再说)。URL 为带有效期的签名 CDN URL。 |
| 生成 | 异步任务。`POST /v1/jobs`(带 `Idempotency-Key`)→ `job_id`;进度 SSE `GET /v1/jobs/{id}/events`,断线退化轮询 `GET /v1/jobs/{id}`;取消 `DELETE /v1/jobs/{id}`;完成同时发 App 推送。两阶段渲染:先出 2–3 个低质量预览,采用后再触发高质量渲染(新 job)。质检重试/降级全在后端,前端拿到的已过质检,`qc` 仅诊断。 |
| 积分 | 后端唯一权威。提交时冻结预估,结束结算,响应带 `charged` 和最新 `balance`。后端失败/兜底仍不合格:全退;执行前取消:全退;执行中取消:已耗算力不退、剩余退(比例待产品财务定);看完候选选"都不要":不退。估价由后端随 `intent/parse` 的 Op 响应返回 `estimate: {credits, eta_s}`。mix/master 不调后端,0 积分。 |
| 登录与工程 | 原生壳经 JS Bridge 注入短期 token,前端用 `Authorization: Bearer`,过期请求原生刷新;不用 Cookie。桌面 Web 走网易账号标准登录,拿同类 token。工程存服务端(`GET/POST /v1/projects`、`GET /v1/projects/{id}`),版本树只存 Op + 产物引用,版本 id 后端分配,写入用 `parent_version` 乐观锁,冲突 409。 |
| 解析(LLM) | p50 ≤ 1.5s,p95 ≤ 3s;前端 8s 超时提示重试。多轮上下文后端保存,前端带 `session_id`,同一指令最多澄清 1 次,用户记忆也在后端。请求补 `bpm`、`key`、`lyrics`、`recent_ops`。输出必须符合 Op schema,不合法的后端拦截。 |

## 0.1 前端已按此调整(已完成)

- `Backend.parse` 请求带 `session_id` 和 `context{bpm, lyrics, ...}`,结果可带 `estimate`;前端 8 秒超时中止并提示"解析超时了,请重试"。
- `Backend.generate` 返回 `candidates[]`、`qcFail`、`jobId`,支持 `onProgress` 与 `AbortSignal`(真实实现里对应 SSE 与 DELETE)。
- 候选里的 `seed` 仅 mock 使用,接入后删除。

## 0.2 前端还欠的活(等后端联调/确认后做)

1. **HttpBackend**:封装 jobs 的 POST、SSE、轮询降级、取消;统一 `Authorization` 与 401 刷新。
2. **候选试听改走音频**:用 `timing` 做按小节循环和 A/B 同位置切换;桌面按需拉 `stems`;现在的本地合成只留给 mock。
3. ~~积分显示以后端为准~~:MVP 不做,已移除。
4. **两阶段渲染 UI**:采用候选后触发高质量渲染,需要新的进度/完成状态。
5. **工程加载与保存**:启动时拉工程、采用时写版本、409 冲突处理;目前全在内存,刷新即丢。
6. **登录 / JS Bridge**:MVP 后置(先用固定会话);取 token、过期刷新,依赖 App 平台组。

## 0.3 仍待确认

- 执行中取消的退款比例(产品、财务)。
- JS Bridge 的能力清单与 token 有效期(App 平台组)。
- 两阶段渲染:高质量渲染的 job 如何关联到所采用的候选(建议 `POST /v1/jobs` 带 `from_candidate_id`)。
- 推送到达后,前端页面是否仍在前台、如何拉起(原生壳还是深链)。
- SSE 在 WebView 内是否可用(部分内核对长连接有限制),决定轮询是否要做成默认。

---
以下为 v0 原文(示例形状有变化的地方以 §0 为准):


> 读者:后端同事。目的:对齐前端目前**假定**的接口形状,请逐条确认或改写。
> 前端所有后端调用都集中在 `studio/packages/editor-core/src/backend.ts` 的 `Backend` 接口里;接口定下来后,前端只需新增一个 `HttpBackend` 实现,UI 不用改。
> 标 **【待定】** 的是前端无法自己决定、需要后端/产品拍板的问题。

## 0. 通用约定(建议)

- 协议:HTTPS + JSON,UTF-8。时间用 ISO 8601。
- 鉴权:【待定】Cookie 会话 / Bearer token。前端 WebView 里如何拿到登录态也待定。
- 错误:非 2xx 时返回 `{ "code": "string", "message": "给用户看的中文" }`。前端会直接展示 `message`。
- 小节编号:接口里用 **1 起、闭区间**(`bars: [17, 24]`),与现有编辑指令 JSON 一致;前端内部是 0 起,由前端转换。
- 幂等:耗时/扣费接口都带 `Idempotency-Key` 请求头,避免重试时重复扣积分。

## 1. 统一编辑指令(Op)

所有对歌曲的修改都是一个 Op(见 `specs/Design.md`)。前端现在发出的形状:

```json
{
  "op": "regenerate",
  "scope": { "bars": [17, 24], "tracks": ["drums"] },
  "intent": { "density": 1, "hint": "更密" },
  "keep": ["tempo", "key", "outside_selection"],
  "candidates": 3,
  "source": "chat",
  "client": "desktop",
  "parent_version": "v4"
}
```

| op | scope | intent | 走哪条路 |
|---|---|---|---|
| `regenerate` | 小节范围 + 轨道 | `density?`(数值) `hint?`(文字) | 生成模型 |
| `restyle` | 整首 | `style`(风格 id) | 生成模型 |
| `mix` | 小节范围 + 轨道 | `vol?` `bright?` | 前端本地 DSP,**不调后端** |
| `master` | 无 | 无 | 前端本地,**不调后端** |

- `source`:`chat | timeline | panel | agent | button | clarify | section`,仅用于数据回流分析。
- `client`:`app | desktop`。
- 轨道 id:`vocal, drums, bass, keys, pad`(共 5 条,以前端 `TrackId` 为准)。
- 风格 id 见 `studio/packages/editor-core/src/constants.ts` 的 `STYLES`。

## 2. 接口清单

### 2.1 `POST /v1/intent/parse`  — 把用户的话解析成指令

现状:前端本地规则解析(`parseIntent`),准备替换为 LLM。

请求:
```json
{
  "text": "把副歌的鼓弄密一点",
  "context": {
    "sections": [{ "name": "副歌", "bars": [17, 24] }],
    "bars": 32,
    "selection": { "bars": [17, 24], "tracks": ["drums"] }
  }
}
```

响应(四种 `kind`,前端已按此渲染):
```json
{ "kind": "op", "op": { "op": "regenerate", "scope": {...}, "intent": {...} }, "confidence": "高" }
{ "kind": "clarify", "text": "改哪一段?", "options": [{ "label": "副歌", "op": {...} }, { "label": "再说一次", "say": "..." }] }
{ "kind": "nope", "text": "暂不支持这个操作", "options": [...] }
{ "kind": "publish" }
```
- `confidence`:`高 | 中`。目前只影响确认卡上的提示文字。
- 选项里 `op` 与 `say` 二选一:`op` 直接生效,`say` 会作为新一句话再次解析。
- 【待定】延迟预期。前端当前在解析期间锁住输入,超时多久放弃?
- 【待定】`parse` 是否需要带最近几轮对话做多轮理解。

### 2.2 `POST /v1/generate`  — 生成 3 个候选(耗时,扣积分)

请求:
```json
{ "op": { ...Op, 见第 1 节 }, "base_version": "v4" }
```
前端现在还会传整首歌的快照 `base`(曲速、调性、各轨参数、歌词等);【待定】后端是否自己按 `base_version` 取,避免前端上传。

响应(同步版):
```json
{
  "candidates": [
    { "id": "c1", "label": "A", "audio_url": "...", "notes": { ... } },
    { "id": "c2", "label": "B", "..." : "..." },
    { "id": "c3", "label": "C", "..." : "..." }
  ],
  "qc": { "passed": false, "reason": "副歌第 3 小节音量偏高" }
}
```

- **重点【待定】候选的数据形态**:现在前端用「种子」在本地合成试听,真实后端要给什么?
  - 方案 A:返回音频 URL(分轨 + 混合)。前端试听简单,但按小节循环试听、改混音需要分轨。
  - 方案 B:返回符号数据(音符/MIDI)。前端用现有 Web Audio 引擎演奏。
  - 前端倾向:**分轨音频 + 小节对齐的时间信息**。需要和音频同学确认。
- 耗时:原型里重生成约 1.4 秒、换风格约 2.2 秒。真实模型应该更慢,【待定】:
  - 同步等待,还是 **异步任务**(`POST` 返回 `task_id`,前端轮询 `GET /v1/tasks/{id}` 或用 SSE 推进度)?前端建议异步,进度条才有真实数据。
- `qc`:质检结果。前端现在只展示提示,不阻止试听。【待定】质检不通过是否退积分。
- 失败:返回错误后前端会**退还本地显示的积分并解锁**;因此后端应保证失败不扣费(或明确返回已扣金额)。
- 取消:前端接口已支持 `AbortSignal`。【待定】后端是否提供 `DELETE /v1/tasks/{id}`,以及取消后是否退积分。

### 2.3 `POST /v1/versions`  — 采用候选 / 保存版本

用户「采用」候选或应用一次 DSP 修改时,前端新增一个版本节点(版本树,可回退再分叉)。目前**纯本地内存**,刷新即丢。

请求:
```json
{
  "project_id": "p1",
  "parent": "v4",
  "label": "副歌 鼓(更密) · 候选 B",
  "op": { ...Op },
  "candidate_id": "c2",
  "mix_state": { "tracks": { "drums": { "vol": 0.8, "bright": 0 } }, "master": {...} }
}
```
响应:`{ "id": "v5", "created_at": "..." }`

- 配套:`GET /v1/projects/{id}/versions`(整棵树)、`GET /v1/projects/{id}`(当前歌曲)。
- 【待定】版本 id 由后端分配还是前端分配(前端当前用 `v1, v2...`)。
- 【待定】是否保存**每个版本的完整快照**还是只存 Op 链、按需回放。

### 2.4 `POST /v1/publish`  — 发布(对外、不可逆)

请求:`{ "project_id": "p1", "version": "v5" }`
响应:`{ "ok": true, "message": "已提交审核" }` 或 `{ "ok": false, "message": "失败原因" }`

- 前端发布前有 L2 强确认卡,说明将提交:成品音频、分轨、歌词、元数据、**AI 生成标识**。
- 【待定】发布走哪个现有发行接口、是否需要审核状态轮询。
- 【待定】7 天后的播放、完播、跳出点数据如何回流给 Agent(前端设想:`GET /v1/projects/{id}/feedback`,Agent 据此调整下一首建议)。

### 2.5 积分

前端现在本地起始 120,重生成按「轨道数 × 小节数 / 8 向上取整 × 3」估价,换风格固定 20,DSP 免费。

- 【待定】**以谁为准**:建议后端是唯一权威,前端只展示。
  - `GET /v1/credits` → `{ "balance": 120 }`
  - `POST /v1/generate` 返回 `charged` 与最新 `balance`,前端以此更新。
- 【待定】估价公式放前端(确认卡上要提前显示「约 N 积分」)还是后端提供 `POST /v1/estimate`。

### 2.6 登录与项目

【待定】全部。前端目前没有登录页、没有项目列表,一直打开同一首演示歌《夏夜未眠》。需要:登录态获取方式、项目列表/新建/打开、歌曲数据结构(见下)。

## 3. 歌曲数据结构(前端当前使用)

```ts
Song {
  style, bpm, master, bars,           // 32 小节
  sections: [{ name, from, to }],     // 前端内部 0 起、右开区间 [from, to);接口层用 1 起闭区间 bars
  lyrics:   [{ bar, text }],          // bar 为 0 起,每句占 4 小节
  tracks:   { vocal|drums|bass|keys|pad: Cell[bars] },  // Cell { seed, density(-1 表示该小节无内容) }
  mix:      { 轨道: { vol, bright(-2..2) } }
}
```
`Cell.seed` 是现在本地合成的随机种子,真实后端接入后会被音频/音符数据取代,届时结构需要一起重新设计。

## 4. 需要尽快拍板的 5 件事(按阻塞程度)

1. 候选的数据形态(音频 vs 音符)与是否分轨 —— 决定前端试听/混音架构。
2. 生成是同步还是异步任务,以及进度/取消能力。
3. 积分以谁为准、失败是否退款。
4. 登录态与项目存储(WebView 内如何拿登录态)。
5. 解析接口(LLM)的延迟预期与多轮上下文。
