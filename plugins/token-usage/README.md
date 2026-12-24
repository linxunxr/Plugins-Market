# 输入框 Token 用量（token-usage）

在 ZCode 输入框下方的状态栏显示当前对话累计消耗的 tokens 与缓存命中率。
轮数/步数与实时速度由配套插件「输入框 Token 活动」（`token-activity`）与「输入框 Token 速度」（`token-status`）显示。

## 更新记录

| 日期       | 变更内容                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-24 | 0.3.0：胶囊文案优先保留 `tok` 单位并改为「tok·缓存」紧凑格式（宽度放得下时用「缓存命中」）；轮数/步数由 token-activity 单独显示 |
| 2026-12-24 | 0.2.0：胶囊文案参考 DSH 改为「累计 tokens + 缓存命中」并在宽度不足时自动压缩；悬停提示新增命中率与轮数/步数                     |
| 2026-12-24 | 初版 0.1.0：从 token-status 拆出，单独展示本对话累计 tokens 与缓存命中率（避免胶囊文字被截断）                                  |

## 显示内容

输入框下方状态栏里的胶囊形按钮（数据库图标）上显示：

```text
60.7M tok·缓存98%
```

- **60.7M tok**：当前对话累计消耗的 tokens（输入 + 输出，包含缓存命中部分）
- **缓存98%**：缓存读取 tokens 占输入 tokens 的比例；接近 100% 时保留一位小数（如 `99.6%`），不会四舍五入成 100%

ZCode 的 `composer.status` 胶囊正文可用宽度约 130px（界面字号 16px 时正文 14px），
完整文案 `60.7M tok · 缓存命中 84%` 放不下，插件按实测字宽从宽到窄自动挑选用得下的：
`60.7M tok · 缓存命中 84%` → `60.7M tok·缓存命中84%` → `60.7M tok·缓存84%` → `60.7M·缓存命中84%` → `60.7M·缓存84%`。

鼠标悬停显示明细：

```text
本对话：60.7M tok（输入 60.7M · 输出 1.2M）
缓存读取 58.6M · 命中 84%
共 71 轮 363 步
模型：minimax-m-plan-cn/DeepSeek-Flash
点击刷新统计
```

没有缓存数据时不显示缓存段，胶囊只显示 `N tok`。点击胶囊按钮立即刷新一次统计。

## 数据来源

| 数据                     | 来源                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| 本对话累计 tokens        | ZCode 本地用量库 `db.sqlite` 的 `model_usage` 表，按 `session_id` 汇总 `query_source='main_turn'` 行 |
| 缓存命中率               | 同一张表的 `cache_read_input_tokens / input_tokens`（与 ZCode 上下文面板的口径一致）                 |
| 轮数、步数（仅悬停提示） | 同一张表 `turn_id` 与 `logical_request_id` 的会话去重数                                              |
| 刷新时机                 | 切换/聚焦会话时、收到 `models.onDidGenerate` 的 `final` 事件后、点击胶囊时                           |

`db.sqlite` 路径依次从 `ZCODE_DATA_BASE_DIR`、`~/.zcode/v2/setting.json` 的 `dataBaseDir`、`~/.zcode/v2/config.json` 的 `dataBaseDir`、用户主目录下的 `.zcode/cli/db/db.sqlite` 中查找。数据库只读打开，不会写入。
读不到数据库时退化为只统计本次会话中 `final` 事件带回来的输出 tokens，并在悬停提示中注明。

## 依赖的 ZCode 能力

- 扩展宿主与扩展 API（manifest 的 `extension` 字段，`engines.zcode: ^1.4.0`，对应 ZCode Desktop 4.2.x）
- 输入框状态槽位 `composer.status`（manifest 的 `slots` 字段，每个插件最多 1 项）

## 安装

插件托管在 GitHub 插件仓库 [`linxunxr/Plugins-Market`](https://github.com/linxunxr/Plugins-Market)：

1. 打开 **插件市场 → 添加 → 添加插件市场**
2. 填入仓库地址：`linxunxr/Plugins-Market`（或 `https://github.com/linxunxr/Plugins-Market`、`git@github.com:linxunxr/Plugins-Market.git`）
3. 在 **个人 → plugins-market** 安装「输入框 Token 用量」，并确认已安装配套的「输入框 Token 活动」（`token-activity`）与「输入框 Token 速度」（`token-status`）
4. 如 ZCode 提示需要确认扩展激活，按提示允许

安装后在 **设置 → 插件** 可查看与管理。

## 排查

- 输入框下方没有显示：确认插件已启用；回到有已发送消息的对话（新对话发送第一条消息后才有用量记录）
- 只有速度没有累计 tokens，且悬停提示说读不到本地用量库：检查 `db.sqlite` 是否存在于上面的路径之一
- 修改插件源码后不会热更新：在插件市场里刷新市场并更新插件，或重新安装
