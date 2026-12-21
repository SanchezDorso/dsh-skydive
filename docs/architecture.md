# 架构

## 分层

```
plugin.js            DSH 注册、工具 schema、技能注入
   │
flow.js              引擎编排：connect → observe → stream → waves → dispatch → proof
   │
   ├── core/grammar.js     封闭命令语言，字符串始终是数据
   ├── core/stream.js      流式解码，逐行提交
   ├── core/dag.js         依赖分析、并发波次、预解析
   ├── core/scheduler.js   并行调度器
   ├── core/actions.js     命令 → 后端调用（纯转换）
   ├── core/identity.js    稳定控件标识与跨帧重定位
   ├── core/policy.js      结构化风险策略
   ├── core/capability.js  一次性能力令牌
   ├── core/proof.js       完成证明
   ├── core/observation.js 帧哈希、增量观察
   └── core/session.js     会话持久化
   │
backend/interface.js  后端契约
   ├── backend/dsh.js     DSH 适配器（唯一知道 DSH API 的地方）
   └── backend/memory.js  测试/基准后端
```

## 并行流水的正确性边界

并行只发生在**不改变窗口状态的读取**和**控件预解析**：

- 模型生成第 N 行时，第 N-1 行正在派发。
- 派发第 N 行时，第 N+1 行的控件引用已在当前快照上预解析。
- 只读命令（observe / expect / watch）在 `parallel` 组内并发。
- 写入命令默认串行；`parallel` 组内只有指向完全相同控件的两个写入才冲突并拆分。

**输入派发永不投机。** 任何派发前都会重新核对策略、能力令牌和帧。审批后窗口变化会触发重新观察与策略复检。

## 完成证明的状态

| 状态 | 含义 |
| --- | --- |
| `matched` | 独立回执或外部 validator 确认成功 |
| `dispatched` | 输入已被原生端接受，但无独立成功证据 |
| `unverified` | 未派发或证据不足 |
| `preview` | 只读预览 |

模型返回 `done` 只表示计划结束（`stopReason: done`），不改变完成状态。

## 可移植性

引擎不 import 任何 DSH 模块。要移植到其他宿主，只需实现 `Backend` 契约：

- `capabilities()` / `listApps()` / `findApp()` / `listWindows()`
- `getState()` / `screenshot()` / `dispatch()` / `approve()` / `streamPlan()` / `validate()`

`MemoryBackend` 是最小可用参考实现。
