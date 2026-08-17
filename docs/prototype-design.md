# dsh-chat-tree 原型设计文档

> 状态：设计定稿 v1.0（2026-08-17 头脑风暴产出，关键决策已确认）
> 实施进度：✅ 阶段0–4 全部完成（2026-08-17）· ✅ 浏览器端到端实机验证通过（puppeteer + 真实 LLM：建会话→提问→选区追问→分支生成→AI 锚定答复）· ✅ 阶段5 开源准备（英文 README/架构文档/LICENSE）
> 发现并修复的真实 bug：① bundle 包装器缺少 module 声明 ② remote.chatTree 命名空间注入死锁（改为 mount 后 ctx.inject 解析）
> 待办：GitHub 仓库发布（需用户账号）· 流式渲染（可选）
> 已知限制：compaction 压缩后旧注入消息被替换，树结构需靠阶段4 的快照重注入恢复
> 配套：本文档对应的所有技术结论均基于对 DSH 0.1.0-rc.6 安装产物的源码级核查
> 语言决策：项目代码注释与公开文档（README/架构文档）以**英文**为主；本文档为内部开发工作文档，保留中文
> 决策状态：D1–D5 已按推荐方案定稿（见第 8 节）；D6 语言 = 英文为主

---

## 1. 背景与痛点

在与 AI 的长对话中，AI 的一次长答复往往包含多个值得追问的点。但在时间线式 UI 中：

1. 追问会「挤走」原答复，几轮之后很难再回到最初答复中的其他疑问点；
2. 用户的思维链（哪段话引出了哪个追问、追问之间如何分叉）被时间线抹平，AI 和人自己都难以回溯。

**目标**：把对话的组织形式从「时间线」变为「树」——用户可以在答复中选择一段文字发起追问，追问在树上成为该答复的一个叶子节点；叶子可继续长出叶子；每个节点可快速折叠、回到任意祖先。底层会话仍然是一条标准的时间线（AI 所能接受的形态），树只是时间线的一个**投影**。

**关键约束**（用户原话提炼）：

- 追问时在选中文字上弹出悬浮框输入问题；
- 树节点可折叠，可「返回上级」；
- 底层会话内容仍按时间线交互（不改变 AI 的上下文协议）；
- 插件向上下文中注入描述性文字，UI 不展示（或极简展示），但 AI 能理解树状结构、推导用户的思维链；
- 最终开源到 GitHub。

---

## 2. 核心概念

### 2.1 时间线（Timeline）—— 事实层

会话日志（session.jsonl）中按序追加的事件流：user/message、assistant/message、tool/call、turn/start 等。**这是唯一的持久真相**：刷新、重启、fork 之后一切从这里重建。

### 2.2 树节点（TreeNode）—— 语义层

一次「追问 + 答复」的单元：

| 字段 | 说明 |
|---|---|
| id | 稳定 ID，格式 t-<n>（n 从 1 起单调递增），由 host 分配 |
| parentId | 父节点 ID；根分支为 null |
| anchor | 锚定：{ messageId, start, end, text }——被选中的答复文本片段 |
| question | 追问正文（纯文本） |
| questionMessageId | 时间线上对应追问的用户消息 ID |
| answerMessageId | 时间线上该轮次的答复消息 ID（流式完成后填充） |
| createdAt | 创建时间 |

规则：
- **根分支**：会话中第一条用户消息即根分支（无 anchor、无注入）。
- **锚定定父**：新节点的父 = 其 anchor 所在答复消息所属的节点。即「选中哪段答复，就挂在哪个答复之下」——与当前滚动位置、焦点无关，语义最干净。
- 任何节点的答复都可以再次被选中锚定，因此树可以无限长深。

### 2.3 锚定（Anchor）

从 assistant 消息渲染出的文本中选中一段。稳定表示 = 消息 ID + 归一化文本中的起止偏移。选区跨 Markdown 渲染时以「纯文本展开后的偏移」为准（归一化空白）。

---

## 3. 总体架构

```
┌──────────────────────────── 浏览器 (Client) ────────────────────────────┐
│  dsh-chat-tree/client  （React 组件，经 slot 注册进 Web UI）                │
│  ├─ 「树」视图 Tab（注册到 conversation.view slot）                        │
│  │    ├─ 树渲染器：读 chatTree 投影 + 会话快照，渲染分支树                   │
│  │    ├─ 文本选区 → 右键菜单「追问此段」→ 悬浮输入框                        │
│  │    └─ 折叠/展开、祖先面包屑、锚点高亮                                   │
│  └─ ctx.remote.$mount() 挂载 chatTree Remote → 调用 ask(...)             │
└────────────────────────────────┬─────────────────────────────────────────┘
                                 │ Typert Remote RPC（HTTP /api）
┌───────────────────────────────▼─────────────────────── Host ────────────┐
│  dsh-chat-tree（Cordis 插件，host 平面，单包双面）                          │
│  ├─ ChatTreeService（TypertRemoteService）                                │
│  │    └─ ask({ sessionId, anchor, question })                            │
│  │        1. 解析父节点（= 锚定消息所属节点）                               │
│  │        2. 分配节点 ID，生成「树描述文本」（新节点说明 + 全树摘要）         │
│  │        3. agent.inject(树描述消息)  ← 先注入                           │
│  │        4. agent.followup(追问用户消息) ← 再唤醒驱动                     │
│  ├─ chatTree 投影单元（sessionProjections.register）                      │
│  │    └─ 从 user/message 事件折叠出完整树 → 推送给客户端（全量、last-wins）  │
│  └─ 会话启动钩子：注入一次「树约定说明」（去重）                             │
└──────────────────────────────────────────────────────────────────────────┘
```

**单一事实来源**：树结构不另存状态。每一次树变更 = 一条携带结构化 source 的 user/message 事件（注入消息）。投影、注入文本、客户端渲染全部从日志折叠，天然可重建、无漂移。

---

## 4. 注入消息设计（AI 视角）

### 4.1 消息来源（MessageSource）

利用 DSH 的 merge-extensible 消息来源机制，自定义 source kind：

```ts
// 扩展 @deepseek-ai/dsh-llm 的 MessageSourceMap
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'chat-tree': {
      kind: 'chat-tree';
      nodeId: string;          // t-5
      parentId: string | null;
      anchor?: { messageId: string; start: number; end: number; text: string };
      question: string;
    };
  }
}
```

- **结构化字段**：客户端渲染、投影折叠只读 source（JSON），不需要解析注入文本；
- **content 文本**：面向 AI，人类可读。

### 4.2 会话种子说明（每个会话一次）

会话启动时注入一条（若日志中已存在则跳过）：

```
<chat-tree 约定>
本会话的对话以树状结构组织追问。你会看到形如 <branch> 的消息块，它们不代表用户的新提问，
而是说明用户在你某条答复的某段文本上发起了追问。树节点有稳定 ID（如 t-5）与父节点 ID。
理解这些结构有助于你把握用户的思考脉络，回答追问时可以参考被锚定的原文语境。
</chat-tree 约定>
```

### 4.3 每次追问的注入（关键：先 inject，后 followup）

在用户消息之前注入一条：

```
<branch id="t-5" parent="t-2">
锚定：节点 t-2 的答复中的文本「……被选中的原文……」（来自消息 m-8）
追问：「……用户的问题……」
当前对话树：
  t-1 (根)「如何实现树状对话？」
  └─ t-2「叶子节点的定义」
     ├─ t-3「折叠机制如何工作？」
     └─ t-5 (本分支，新)「折叠后如何回到上级？」
</branch>
```

- 每次注入都带**完整树摘要**（每节点一行：ID + 层级 + 问题摘要）。AI 因此始终拥有完整结构、能推导用户的思维链；树在数百节点以内时 token 成本可忽略。
- 注入顺序保证：agent.inject() 排队到下一个 pre-step 且**不唤醒驱动**；随后 agent.followup() 唤醒驱动，pre-step 会按序同时拿到注入与追问。这是 DSH 官方的消息进入顺序保证。
- 锚文本双保险：注入里带锚文本，**追问的用户消息里也带引用块**（见 4.4），即使注入因竞态错过，AI 依然知道被追问的原文。

### 4.4 追问的用户消息（AI 实际回答的那条）

```
针对你上面的回答，我想追问这一段：

> 「……被选中的原文……（锚文本）」

……用户的问题……
```

在树视图中，这条消息以「引用块 + 问题」的追问卡片呈现；在时间线视图中就是普通用户气泡。

---

## 5. chatTree 投影（客户端读模型）

```ts
// host 侧注册的投影单元 key: 'chatTree'
interface ChatTreeProjection {
  version: 1;
  seedInjected: boolean;                 // 种子说明是否已注入（去重用）
  nodes: TreeNodeView[];                 // 完整树（按创建顺序）
  // TreeNodeView = TreeNode 的紧凑视图（无 question 正文全文，保留摘要）
}
```

- 折叠规则：扫描 user/message 事件——source.kind === 'chat-tree' → 节点；source.kind === 'user'（首条）→ 根节点；assistant/message → 填充 answerMessageId（按 turn 关联）。
- 全量值 last-wins 推送，客户端 useProjection('chatTree') 读取；与事件窗口分页无关，**始终完整**。

---

## 6. UI 设计（树视图）

### 6.1 视图 Tab

注册 conversation.view 条目：{ id: 'chat-tree', order: 10, label: '树' }。默认时间线视图保留，可随时切换对照。

### 6.2 布局

```
┌ 树状视图 ──────────────────────────────────────────────────────┐
│ [面包屑: 根 › t-2 › t-5]        [全部折叠] [全部展开]  [刷新]      │
│                                                                  │
│ ● t-1 根提问：「如何实现树状对话？」                              │
│   └ 答复 #1（Markdown，锚定文本高亮）                            │
│     │                                                            │
│     ├─ ● t-2 「什么是叶子节点？」      [−] 折叠按钮              │
│     │    └ 答复 #2 ...                                           │
│     │      │                                                     │
│     │      └─ ● t-5 「折叠后如何回到上级？」  ⭐ 当前焦点         │
│     │           └ 答复 #3 ...（流式/完成渲染）                    │
│     │                                                            │
│     └─ ● t-3 「上下文注入怎么工作？」     [+] 已折叠              │
│          （折叠后仅剩一行摘要 + 子分支计数）                       │
└──────────────────────────────────────────────────────────────────┘
```

- **节点卡片**：折叠按钮 + 标题行（问题摘要）+ 引用块（若为追问）+ 答复正文（可继续选区追问）。
- **折叠**：收起该节点全部子树 → 单行摘要「t-5 追问：…（2 个子分支）」；点击展开。
- **返回上级**：面包屑点击任意祖先即滚动展开到该祖先；「全部折叠」一键回到根层。
- **非树内容**：工具调用折叠为节点卡片上的小标记「⚙ 工具 ×N」；未锚定的普通提问按决策 D2 处理。
- **时间线视图**：注入消息渲染为一条可折叠细行（「🌿 分支 t-5」），默认折叠，不打扰阅读。

### 6.3 追问交互流

1. 在任意答复文本中**选中一段**；
2. **右键** → 菜单「💬 追问此段」；
3. 选区附近弹出**悬浮输入框**：顶部显示引用块（选中文本，只读），下方 textarea（Enter 发送，Shift+Enter 换行，Esc 取消）；
4. 发送 → 调 chatTree.ask() → 输入框关闭，父节点下出现「⏳ 等待答复…」的新节点；
5. 答复流式到达 → 节点更新为完整追问卡片（v1 先做完成态渲染，流式渲染为增强项）。

### 6.4 交互细节

- 选区在**根提问**中也可锚定（根节点无 parent → 其追问为根级兄弟分支？或直接禁止，v1 仅允许对答复文本追问——语义更清晰）；
- 折叠状态、当前焦点为 UI 状态，存 localStorage（按 sessionId 隔离）；
- 追问发送时机：v1 排队（当前轮结束后回答）；「插话（打断）」作为 v1.5 增强（见决策 D5）。

---

## 7. 与 DSH 的集成点（技术方案，已源码级核实）

| 能力 | DSH 机制 | 依据 |
|---|---|---|
| 自定义视图 Tab | conversation.view slot（list 条目，{id, order, label}），ctx.slots.register | ui-conversation README / contract/views.d.ts |
| 树投影推送客户端 | ctx.sessionProjections.register（全量值 last-wins）+ 客户端 useProjection | dsh-session-projection README |
| 注入模型上下文 | agent.inject(UserMessage)——排队到下一 pre-step，不唤醒驱动；idle 时挂起直到 followup/steer 唤醒 | dsh-agent runtime-types.d.ts |
| 发送追问 | agent.followup(UserMessage)——普通追问轮次并唤醒驱动 | 同上 |
| 客户端 RPC | host：TypertRemoteService + @Remote；client：ctx.remote.$mount() 后直调 | dsh-api-gateway README / message-feedback 范例 |
| 自定义消息来源 | merge-extensible MessageSourceMap（插件加自己的 kind） | dsh-llm message.d.ts |
| 会话启动钩子 | agent/session-start 事件 | dsh-agent runtime-types.d.ts |
| 客户端包加载 | package.json exports["./client"] + "dsh": {"client": {...}} 标记；host 扫描后编入 window.__DSH_BOOT__ | dsh-client-modules README |
| 客户端包产物 | window.__ModuleLoader__.load({id, factory}) 包裹格式，externals 走模块图；构建工具 tsdown | 产物实例（lib/client.js） |
| 开发热重载 | tsdown --watch → client-hmr SSE 重载（无需手动刷新） | dsh-client-hmr README |
| 挂载到 profile | web profile 的 cordis.patch.yml 增加一行 + pnpm 安装包 | web-app cordis.patch.yml 实例 |

**双面包结构**（单包两个入口）：

```
dsh-chat-tree/
├─ package.json      # "dsh": { "client": { "platform": "web", ... } }, exports: { ".", "./client" }
├─ src/host/         # Cordis 插件：ChatTreeService + 投影单元 + 会话钩子
└─ src/client/       # React：树视图 Tab + 悬浮输入框 + remote 调用（tsdown 打包）
```

---

## 8. 关键设计决策（已定稿 ✅）

| 编号 | 决策点 | 定稿结论 |
|---|---|---|
| D1 | 视图策略 | 新增「树」Tab，保留时间线视图 |
| D2 | 未锚定的普通提问入树方式 | 作为新的根分支（无状态、确定性） |
| D3 | 追问用户消息是否带引用块 | 带（AI 不依赖注入时序，双保险） |
| D4 | 注入携带的树信息量 | 新节点说明 + 完整树摘要（每节点一行） |
| D5 | 追问发送时机 | v1 排队 followup；v1.5 增加「插话」steer |
| D6 | 项目语言 | 代码注释与公开文档英文为主 |

---

## 9. 分阶段实施计划

### 阶段 0 —— 环境与骨架（半天）
- 初始化 pnpm 仓库；包名 dsh-chat-tree；
- 复刻 tsdown 打包（对照 dsh 包产物格式）；写最小 client 插件（注册一个 hello Tab）+ 最小 host 插件（echo Remote）；
- 挂载到 web profile（cordis.patch.yml + pnpm），验证加载与 RPC 通。

### 阶段 1 —— 注入链路（核心，1~2 天）
- host：ChatTreeService.ask = 解析父节点 → 生成树描述文本 → inject → followup；
- host：chatTree 投影单元（fold：user/message + assistant/message + 首消息根节点 + 种子去重）；
- 验证：模型能看到 <branch> 块；投影全量正确；刷新后重建一致。

### 阶段 2 —— 树视图 v0.1（2~3 天）
- 树 Tab：读投影渲染只读树（根 + 分支 + 答复正文）；
- 锚定文本在答复中的高亮；时间线里 branch 行的折叠渲染。

### 阶段 3 —— 追问交互 v0.2（1~2 天）
- 选区 → 右键菜单 → 悬浮输入框 → ask → 节点出现（含等待态）；
- 折叠/展开、面包屑、全部折叠/展开。

### 阶段 4 —— 打磨（1~2 天）
- 流式渲染、插话（steer）、compaction 后全树重注入、性能与样式；
- 单测：投影 fold、注入文本生成。

### 阶段 5 —— 开源准备
- README（中/英）、架构说明、AI 上下文协议文档、演示截图/GIF；
- GitHub 公开仓库发布 +（可选）npm 发布。

---

## 10. 风险与注意点

1. **注入时序竞态**：inject 与 followup 同 tick 先后调用，pre-step 一并领取；但 steer 场景若 pre-step 已 claim 批会漏注入 → 锚文本双保险（D3）兜底；阶段 1 实测验证。
2. **事件窗口分页**：旧消息可能在客户端分页窗口之外 → 树结构必须走投影（全量）而非事件窗口；渲染旧节点答复全文时需懒加载历史分页（v1 先显示「窗口外，加载历史」占位）。
3. **compaction 压缩**：自动压缩会把旧注入消息折叠成摘要，树信息丢失 → 侦听压缩完成事件后重新注入全树摘要（阶段 4）。
4. **token 成本**：全树摘要 O(树规模) × 注入次数；数百节点内可忽略，超阈值改策略 D4C。
5. **KV 缓存**：每次追问的注入消息位于对话中段，会打断前缀缓存——这是树状追问的固有代价，与普通多轮对话等价，可接受。
6. **根节点语义**：首条消息即根。若用户从未在树视图操作，树 = 若干根分支的并排（每个普通提问一根），退化为普通对话，无副作用。
7. **fork/多会话**：树随会话日志走；fork 自动继承树（免费特性）。多标签页并发 ask 的节点 ID 分配由 host 进程内单调计数保证唯一。
