# 输入框 Token 速度（token-status）

在 ZCode 输入框下方的状态栏显示本轮生成的实时速度与首字延时。
累计 tokens 与缓存命中率由配套插件「输入框 Token 用量」（`token-usage`）显示。

## 更新记录

| 日期       | 变更内容                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------- |
| 2026-12-24 | 0.2.0：拆分展示——本插件只显示速度与首字（单胶囊宽度受限，原先速度与累计 tokens 一起被截断） |
| 2026-12-24 | 初版 0.1.0：输入框下方显示 token/s 与本对话累计 tokens，悬停显示首字延时与缓存命中率明细    |

## 显示内容

输入框下方状态栏里的胶囊形按钮（仪表盘图标）上显示：

```text
222 tok/s · 2.4s
```

- **tok/s**：生成速度；流式时按当前输出估算，请求结束后取最终统计
- **2.4s**：本轮请求的首字延时（TTFT）；流式生成中暂不显示，请求结束后出现

ZCode 的 `composer.status` 胶囊正文可用宽度只有约 105px，一个插件最多贡献一个胶囊，
所以速度与首字单独占一个胶囊，累计 tokens 与缓存命中率放到配套插件 `token-usage`。

鼠标悬停显示明细：

```text
本轮：首字 2.4s · 222 tok/s · 输出 306 tok
模型：minimax-m-plan-cn/DeepSeek-Flash
点击刷新统计
```

点击胶囊按钮立即刷新一次统计。

## 数据来源

| 数据                 | 来源                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| 实时速度、首字、输出 | ZCode 扩展能力 `models.onDidGenerate`（`streaming` / `final` 事件，仅 `main_turn` 主对话请求）        |
| 重开会话后的首屏数据 | ZCode 本地用量库 `db.sqlite` 的 `model_usage` 表最近一次完成的 `main_turn` 请求（按耗时算速度与首字） |

`db.sqlite` 路径依次从 `ZCODE_DATA_BASE_DIR`、`~/.zcode/v2/setting.json` 的 `dataBaseDir`、`~/.zcode/v2/config.json` 的 `dataBaseDir`、用户主目录下的 `.zcode/cli/db/db.sqlite` 中查找。数据库只读打开，不会写入。

## 依赖的 ZCode 能力

- 扩展宿主与扩展 API（manifest 的 `extension` 字段，`engines.zcode: ^1.4.0`，对应 ZCode Desktop 4.2.x）
- 输入框状态槽位 `composer.status`（manifest 的 `slots` 字段，每个插件最多 1 项）

## 安装

插件托管在 GitHub 插件仓库 [`linxunxr/Plugins-Market`](https://github.com/linxunxr/Plugins-Market)：

1. 打开 **插件市场 → 添加 → 添加插件市场**
2. 填入仓库地址：`linxunxr/Plugins-Market`（或 `https://github.com/linxunxr/Plugins-Market`、`git@github.com:linxunxr/Plugins-Market.git`）
3. 在 **个人 → plugins-market** 安装「输入框 Token 速度」与配套的「输入框 Token 用量」（`token-usage`）
4. 如 ZCode 提示需要确认扩展激活，按提示允许

安装后在 **设置 → 插件** 可查看与管理。

## 排查

- 输入框下方没有显示：确认插件已启用；回到有已发送消息的对话（新对话发送第一条消息后才有速度与用量数据）
- 只显示速度没有首字：正在流式生成中，请求结束后会补上首字延时
- 修改插件源码后不会热更新：在插件市场里刷新市场并更新插件，或重新安装
