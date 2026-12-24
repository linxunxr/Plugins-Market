# 输入框 Token 活动（token-activity）

在 ZCode 输入框下方的状态栏显示本对话的轮数与步数（一步 = 一次模型请求）。
实时速度与首字由配套插件「输入框 Token 速度」（`token-status`）显示，累计 tokens 与缓存命中率由「输入框 Token 用量」（`token-usage`）显示。

## 更新记录

| 日期       | 变更内容                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------- |
| 2026-12-24 | 初版 0.1.0：从 token-status 拆出轮数/步数胶囊，悬停显示模型用时、工具用时、平均首字与平均速度 |

## 显示内容

输入框下方状态栏里的胶囊形按钮（脉冲图标）上显示：

```text
71轮 363步
```

- **71轮**：本对话的轮数（有主线模型请求的 `turn_id` 去重数）
- **363步**：本对话的步数（`logical_request_id` 去重数，一步 = 一次模型请求）

ZCode 的 `composer.status` 胶囊正文可用宽度约 130px（界面字号 16px 时正文 14px），
轮数和步数位数很多时（如 `107轮 1805步`）会去掉分隔空格（`107轮1805步`），避免出现省略号。
轮数、步数与上游 DSH 状态栏的 `71 轮 363 步` 同口径。

鼠标悬停显示明细：

```text
本对话：71 轮 363 步
会话：模型用时 14m15s · 工具用时 10m43s · 平均首字 2.1s · 平均速度 184 tok/s
模型：minimax-m-plan-cn/DeepSeek-Flash
点击刷新统计
```

点击胶囊按钮立即刷新一次统计。

## 数据来源

| 数据                         | 来源                                                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 轮数、步数                   | ZCode 本地用量库 `db.sqlite` 的 `model_usage` 表 `query_source='main_turn'` 行的 `turn_id` 与 `logical_request_id` 去重计数                                |
| 模型用时、平均首字、平均速度 | `model_usage` 表 `status='completed'` 行的 `duration_ms`、`time_to_first_token_ms` 与 `output_tokens`（解码耗时 = `duration_ms - time_to_first_token_ms`） |
| 工具用时                     | `tool_usage` 表的 `duration_ms` 合计                                                                                                                       |
| 刷新时机                     | 切换/聚焦会话时、收到 `models.onDidGenerate` 的 `final` 事件后、点击胶囊时                                                                                 |

`db.sqlite` 路径依次从 `ZCODE_DATA_BASE_DIR`、`~/.zcode/v2/setting.json` 的 `dataBaseDir`、`~/.zcode/v2/config.json` 的 `dataBaseDir`、用户主目录下的 `.zcode/cli/db/db.sqlite` 中查找。数据库只读打开，不会写入。
读不到数据库时不显示轮数/步数。

## 依赖的 ZCode 能力

- 扩展宿主与扩展 API（manifest 的 `extension` 字段，`engines.zcode: ^1.4.0`，对应 ZCode Desktop 4.2.x）
- 输入框状态槽位 `composer.status`（manifest 的 `slots` 字段，每个插件最多 1 项）

## 安装

插件托管在 GitHub 插件仓库 [`linxunxr/Plugins-Market`](https://github.com/linxunxr/Plugins-Market)：

1. 打开 **插件市场 → 添加 → 添加插件市场**
2. 填入仓库地址：`linxunxr/Plugins-Market`（或 `https://github.com/linxunxr/Plugins-Market`、`git@github.com:linxunxr/Plugins-Market.git`）
3. 在 **个人 → plugins-market** 安装「输入框 Token 活动」，并确认已安装配套的「输入框 Token 速度」与「输入框 Token 用量」
4. 如 ZCode 提示需要确认扩展激活，按提示允许

安装后在 **设置 → 插件** 可查看与管理。

## 排查

- 输入框下方没有显示：确认插件已启用；回到有已发送消息的对话（新对话发送第一条消息后才有轮数与步数）
- 修改插件源码后不会热更新：在插件市场里刷新市场并更新插件，或重新安装
