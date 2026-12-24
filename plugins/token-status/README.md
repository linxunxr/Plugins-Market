# 输入框 Token 统计（token-status）

在 ZCode 输入框下方的状态栏显示当前对话的 Token 消耗与生成速度。

## 更新记录

| 日期       | 变更内容                                                                           |
| ---------- | ---------------------------------------------------------------------------------- |
| 2026-12-24 | 初版：输入框下方显示 token/s 与本对话累计 tokens，悬停显示首字延时与缓存命中率明细 |

## 显示内容

输入框下方状态栏里的胶囊形按钮（仪表盘图标）上显示：

```text
187 tok/s · 46.5M tok
```

- **tok/s**：生成速度；流式时按当前输出估算，请求结束后取最终统计
- **N tok**：当前对话累计消耗的 tokens（输入 + 输出，包含缓存命中部分）

ZCode 的胶囊按钮宽度只有约 160px，放不下太多指标，所以正文只保留这两项。
鼠标悬停显示完整明细：

```text
本轮：首字 2.4s · 187 tok/s · 输出 306 tok
本对话：46.5M tok（输入 46.4M · 输出 115.6K · 缓存读取 46M（命中 99.1%））
共 138 次请求
模型：minimax-m-plan-cn/DeepSeek-Flash
点击刷新统计
```

其中「首字」是本轮请求的首字延时（TTFT）。没有生成速度但有用量数据时（极少数情况），
胶囊会改为显示 `累计 tok · 缓存N%`。点击胶囊按钮立即刷新一次统计。

## 数据来源

| 数据                 | 来源                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------- |
| 实时速度、首字、输出 | ZCode 扩展能力 `models.onDidGenerate`（`streaming` / `final` 事件）                     |
| 本对话累计 tokens    | ZCode 本地用量库 `db.sqlite` 的 `model_usage` 表，按 `session_id` 汇总 `main_turn` 请求 |
| 缓存命中率           | 同一张表的 `cache_read_input_tokens / input_tokens`                                     |

`db.sqlite` 路径依次从 `ZCODE_DATA_BASE_DIR`、`~/.zcode/v2/setting.json` 的 `dataBaseDir`、`~/.zcode/v2/config.json` 的 `dataBaseDir`、用户主目录下的 `.zcode/cli/db/db.sqlite` 中查找。数据库只读打开，不会写入。
读不到数据库时退化为只统计本次会话中 `final` 事件带回来的输出 tokens，并在悬停提示中注明。

## 依赖的 ZCode 能力

- 扩展宿主与扩展 API（manifest 的 `extension` 字段，`engines.zcode: ^1.4.0`，对应 ZCode Desktop 4.2.x）
- 输入框状态槽位 `composer.status`（manifest 的 `slots` 字段，每个插件最多 1 项）

## 安装

插件托管在 GitHub 插件仓库 [`linxunxr/Plugins-Market`](https://github.com/linxunxr/Plugins-Market)：

1. 打开 **插件市场 → 添加 → 添加插件市场**
2. 填入仓库地址：`linxunxr/Plugins-Market`（或 `https://github.com/linxunxr/Plugins-Market`、`git@github.com:linxunxr/Plugins-Market.git`）
3. 在 **个人 → plugins-market** 找到「输入框 Token 统计」，点击安装
4. 如 ZCode 提示需要确认扩展激活，按提示允许

安装后在 **设置 → 插件** 可查看与管理。

## 排查

- 输入框下方没有显示：确认插件已启用；回到有历史消息的对话（新对话发送第一条消息后才会有 token 记录）
- 只有速度没有累计 tokens，且悬停提示说读不到本地用量库：检查 `db.sqlite` 是否存在于上面的路径之一
- 修改插件源码后不会热更新：在插件市场里刷新市场并更新插件，或重新安装
