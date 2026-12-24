# 输入框 Token 速度（token-status）

在 ZCode 输入框下方的状态栏显示本轮生成的实时速度与首字延时，悬停可看会话的模型用时、工具用时、平均首字与平均速度。
本对话轮数/步数由配套插件「输入框 Token 活动」（`token-activity`）显示，累计 tokens 与缓存命中率由「输入框 Token 用量」（`token-usage`）显示。

## 更新记录

| 日期       | 变更内容                                                                                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-24 | 0.4.0：轮数/步数改由新插件 token-activity 单独显示，本插件胶囊恢复为「速度 + 首字」；悬停提示保留会话级统计                                           |
| 2026-12-24 | 0.3.0：胶囊改为显示本对话轮数/步数与速度（参考 DSH 状态栏），首字移入悬停提示；提示新增模型用时、工具用时、平均首字与平均速度；按胶囊宽度自动压缩文案 |
| 2026-12-24 | 0.2.0：拆分展示——本插件只显示速度与首字（单胶囊宽度受限，原先速度与累计 tokens 一起被截断）                                                           |
| 2026-12-24 | 初版 0.1.0：输入框下方显示 token/s 与本对话累计 tokens，悬停显示首字延时与缓存命中率明细                                                              |

## 显示内容

输入框下方状态栏里的胶囊形按钮（仪表盘图标）上显示：

```text
222 tok/s · 2.4s
```

- **tok/s**：生成速度；流式时按当前输出实时估算，请求结束后取最终统计
- **2.4s**：本轮请求的首字延时（TTFT）；流式生成中暂不显示，请求结束后出现

鼠标悬停显示明细：

```text
本对话：71 轮 363 步
本轮：首字 2.3s · 220 tok/s · 输出 466 tok
会话：模型用时 14m15s · 工具用时 10m43s · 平均首字 2.1s · 平均速度 184 tok/s
模型：minimax-m-plan-cn/DeepSeek-Flash
点击刷新统计
```

点击胶囊按钮立即刷新一次统计。

ZCode 的 `composer.status` 胶囊正文可用宽度约 130px（界面字号 16px 时正文 14px），
放不下 DSH 那样完整的 `71 轮 363 步 · 220 tok/s`，所以把轮数/步数拆到配套插件 `token-activity`，
速度与首字保留在本胶囊，累计 tokens 与缓存命中率放在 `token-usage`，三个胶囊各显示一部分。

## 数据来源

| 数据                         | 来源                                                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 实时速度、首字、输出         | ZCode 扩展能力 `models.onDidGenerate`（`streaming` / `final` 事件，仅 `main_turn` 主对话请求）                                                                        |
| 模型用时、平均首字、平均速度 | 本地用量库 `model_usage` 表 `status='completed'` 行的 `duration_ms`、`time_to_first_token_ms` 与 `output_tokens`（解码耗时 = `duration_ms - time_to_first_token_ms`） |
| 工具用时                     | 本地用量库 `tool_usage` 表的 `duration_ms` 合计                                                                                                                       |
| 轮数、步数（仅悬停提示）     | `model_usage` 表 `query_source='main_turn'` 行的 `turn_id` 与 `logical_request_id` 去重计数                                                                           |
| 重开会话后的首屏数据         | 同上，并取最近一次完成请求的速度与首字                                                                                                                                |

`db.sqlite` 路径依次从 `ZCODE_DATA_BASE_DIR`、`~/.zcode/v2/setting.json` 的 `dataBaseDir`、`~/.zcode/v2/config.json` 的 `dataBaseDir`、用户主目录下的 `.zcode/cli/db/db.sqlite` 中查找。数据库只读打开，不会写入。

## 依赖的 ZCode 能力

- 扩展宿主与扩展 API（manifest 的 `extension` 字段，`engines.zcode: ^1.4.0`，对应 ZCode Desktop 4.2.x）
- 输入框状态槽位 `composer.status`（manifest 的 `slots` 字段，每个插件最多 1 项）

## 安装

插件托管在 GitHub 插件仓库 [`linxunxr/Plugins-Market`](https://github.com/linxunxr/Plugins-Market)：

1. 打开 **插件市场 → 添加 → 添加插件市场**
2. 填入仓库地址：`linxunxr/Plugins-Market`（或 `https://github.com/linxunxr/Plugins-Market`、`git@github.com:linxunxr/Plugins-Market.git`）
3. 在 **个人 → plugins-market** 安装「输入框 Token 速度」，并确认已安装配套的「输入框 Token 活动」（`token-activity`）与「输入框 Token 用量」（`token-usage`）
4. 如 ZCode 提示需要确认扩展激活，按提示允许

安装后在 **设置 → 插件** 可查看与管理。

## 排查

- 输入框下方没有显示：确认插件已启用；回到有已发送消息的对话（新对话发送第一条消息后才有速度与用量数据）
- 只显示速度没有首字：正在流式生成中，请求结束后会补上首字延时
- 修改插件源码后不会热更新：在插件市场里刷新市场并更新插件，或重新安装
