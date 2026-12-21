# 从旧包迁移

`dsh-cua-turbo` 和旧 `dsh-skydive` 都注册 `cua_flow`。迁移前先移除旧包，避免重复注册。

```sh
dsh plugin --profile desktop remove dsh-cua-turbo
dsh plugin --profile desktop add dsh-skydive
```

Web 配置把 `--profile` 换成 `web`。手写配置里的 `name: dsh-cua-turbo` 改为 `name: dsh-skydive`，`id: cua-flow` 可保留。

## 行为差异

| 项目 | 旧包 | 本项目 |
| --- | --- | --- |
| 完成状态 | 模型说 done 可能报完成 | 必须有独立回执或 validator |
| `until` | 可选 | 变更任务强烈建议提供 |
| 审批 | 允许一次 | 单次、帧绑定能力令牌 |
| 并行 | 无 | 只读/预解析并发，输入仍串行 |
| 许可 | 禁止商用 | MIT |

## 首次验证

```
只调用一次 cua_flow 的 status。告诉我 transport 和桌面状态。
不可用就停止。不要打开应用、执行输入或读写文件。
```

确认 `caps.sessionLocked: false` 后，再用隔离的测试窗口试运行。不要用日常浏览器配置。
