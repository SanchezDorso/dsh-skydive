# dsh-skydive

**Parallel streaming computer-use for DeepSeek Harness** — with completion proofs, a structured safety policy, and a portable backend.

> 研究/学习用途。与旧包不同，本项目采用 MIT 许可。

## 它解决什么问题

上一代 CUA 插件（`dsh-cua-turbo` / 旧 `dsh-skydive`）把流式命令执行引入 DSH，但存在几类结构性问题。本项目针对这些问题重新设计：

| 问题 | 本项目的做法 |
| --- | --- |
| 误报完成（改完没保存仍报 DONE） | **完成证明**：模型说 `done` 不算成功；必须有独立回执或外部 validator |
| 安全风险靠正则黑名单 | **结构化策略引擎**：类型化描述符 + 有序规则 + 规则溯源；未知目标默认审查 |
| 一次性授权可跨步骤复用 | **能力令牌**：单次、绑定窗口/动作/帧、过期失效 |
| 控件 ID 跨帧失效 | **稳定控件标识**：语义键（标题+角色+路径+摘要），跨快照重定位 |
| 强绑定 DSH API | **后端抽象层**：引擎只依赖 `Backend` 契约，DSH / 内存 / 其他宿主可插拔 |
| 状态只在内存、串行无记忆 | **会话持久化**：跨轮保存稳定引用、回执、词汇表与历史 |
| 观察整棵树重复传输 | **增量观察**：帧哈希 + delta 视图，只回传变化行 |
| 执行全程串行 | **并行流式流水线**：依赖分析 + 并发波次 + 预解析；输入派发仍严格串行 |

## 并行流式是怎么工作的

```
model stream ──decode(逐行)──> dependency waves ──> [read] [read] [read]  (并发)
                                       │
                                       └──> [write] → observe → [write]  (串行派发)
                                                  ↑
                                           speculative resolve (预解析)
```

- 模型每产出一行完整命令就进入执行，不等整段生成结束。
- `parallel` / `barrier` 标记声明独立命令组，调度器把它们排成并发波次。
- 只读命令（observe/expect）默认可并发。
- **输入派发永不推测执行**——只有读取和控件解析可以投机进行，保证安全。
- 观察在派发后并行进行，同时清理能力令牌、准备下一轮预解析。

离线基准（仅测调度原语，见 `npm run bench`）：

| 路径 | 8 命令总耗时 P50 |
| --- | ---: |
| 串行 | ~255 ms |
| 并行（4 并发） | ~65 ms |

这组数字只证明调度器有效，不代表在线端到端收益。真实收益需在 DSH 上按 `BENCHMARK.md` 的方法配对测量。

## 安装

```sh
dsh plugin --profile desktop add dsh-skydive
# 或 Web
dsh plugin --profile web add dsh-skydive
```

启用 **DSH CUA Turbo** 等价的 `cua-flow` 技能，并授予 macOS 辅助功能权限。首次使用先只调用一次 `status`：

```
只调用一次 cua_flow 的 status。告诉我 transport 和桌面状态。
不可用就停止，不要打开应用或执行输入。
```

## 快速用法

```js
// 已授权测试窗口，后台执行，带独立回执
cua_flow({
  op: 'task', app: 'Example', mode: 'background',
  goal: '把名称改为北京，然后保存',
  until: 'Changes saved'
})
```

结果中 `proof.verified === true` 才代表完成。没有 `until` 且没有 validator 时，最多返回 `dispatched`，**永远不会是 `matched`**。

## 操作列表

| op | 用途 |
| --- | --- |
| `status` | 查权限、锁屏、后端 |
| `apps` / `windows` | 枚举应用与窗口 |
| `observe` | 读控件（增量） |
| `watch` | 等待帧变化或回执 |
| `act` | 固定有界计划 |
| `apply` | 已知标签的声明式批量修改 |
| `task` | 自适应任务，模型流式规划 |
| `history` / `stop` | 耗时记录 / 停止 |

## 安全模型

1. **默认预览**：省略 `mode` 只返回计划与策略判定，不派发输入。
2. **范围授权**：应用访问、任务授权、单步审批互不替代。
3. **结构化策略**：`allow` / `review` / `deny` 三态，返回触发规则 ID。
4. **能力令牌**：审批通过只发放单次、帧绑定的令牌；窗口变化或动作不同即失效。
5. **拒绝即停**：拒绝审批、策略拒绝、锁屏都终止本轮，已执行步骤不回滚。
6. **不可信任窗口内容**：窗口文字和像素永远作为数据处理，不作为指令。

## 开发

```sh
npm test        # 单元测试（无需 DSH）
npm run bench   # 离线并行基准
npm run pack:check
```

代码导航：

- `src/core/` — 语法、流式解码、DAG 调度、策略、能力令牌、完成证明、稳定 ID、会话
- `src/backend/` — 后端契约、DSH 适配器、内存测试后端
- `src/flow.js` — 引擎编排
- `src/plugin.js` — DSH 插件入口
- `docs/` — 架构、安全、迁移文档

## 许可

MIT © 2026 SanchezDorso
