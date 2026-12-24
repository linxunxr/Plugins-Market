# ZCode 插件市场（Plugins-Market）

ZCode 插件集合，同时作为可添加的本地/GitHub 插件市场清单仓库（`marketplace.json` 位于仓库根目录）。
每个插件源码放在 `plugins/<插件名>/` 下，插件目录名与 `.zcode-plugin/plugin.json` 的 `name` 保持一致。

## 更新记录

| 日期       | 变更内容                                                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-24 | 拆成三个胶囊：新增 token-activity 0.1.0 只显示轮数/步数，token-status 0.4.0 恢复速度+首字，token-usage 0.3.0 胶囊带 tok 单位；悬停均带会话统计 |
| 2026-12-24 | 参考 DSH 扩充状态栏：token-status 0.3.0 增加轮数/步数与悬停会话统计，token-usage 0.2.0 改用「缓存命中」文案，胶囊按宽度自动压缩                |
| 2026-12-24 | 新增 Apache-2.0 许可证：仓库根目录 LICENSE 文件，manifest 增加 license 字段与 README 许可说明                                                  |
| 2026-12-24 | 拆分 Token 展示：token-status 升 0.2.0 只显示速度与首字，新增 token-usage 0.1.0 显示累计 tokens 与缓存命中率（单胶囊宽度受限，放一起会被截断） |
| 2026-12-24 | 初版：新增「输入框 Token 统计」插件 token-status 0.1.0，建立市场清单与仓库说明                                                                 |

## 插件列表

| 插件                                | 版本  | 说明                                                                                                             | 源码                     |
| ----------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 输入框 Token 速度（token-status）   | 0.4.0 | 输入框下方显示实时 token/s 与首字延时，悬停看模型/工具用时与均速；配合 token-activity、token-usage 使用          | `plugins/token-status`   |
| 输入框 Token 用量（token-usage）    | 0.3.0 | 输入框下方显示当前对话累计 tokens（带 tok 单位）与缓存命中率；配合 token-activity、token-status 使用             | `plugins/token-usage`    |
| 输入框 Token 活动（token-activity） | 0.1.0 | 输入框下方显示本对话轮数与步数（一步 = 一次模型请求），悬停看模型/工具用时、平均首字与均速；配合另外两个插件使用 | `plugins/token-activity` |

## 在 ZCode 中安装

1. 打开 **插件市场 → 添加 → 添加插件市场**
2. 填入本仓库地址：`linxunxr/Plugins-Market`（或完整 URL `https://github.com/linxunxr/Plugins-Market`、SSH `git@github.com:linxunxr/Plugins-Market.git`）
3. 进入 **个人 → plugins-market**，安装三个配套插件：「输入框 Token 速度」（`token-status`）、「输入框 Token 用量」（`token-usage`）、「输入框 Token 活动」（`token-activity`）
4. 安装后在 **设置 → 插件** 管理启用状态；带扩展的插件若提示确认激活，按提示允许

## 目录结构

```text
Plugins-Market/
  marketplace.json                 市场清单：列出 plugins[] 及其相对路径与展示信息
  LICENSE                          Apache-2.0 许可证全文
  plugins/
    token-status/
      .zcode-plugin/plugin.json    插件 manifest（扩展字段 extension + slots）
      extension/main.mjs           扩展宿主脚本（与 token-usage、token-activity 共用同一份源码）
      README.md                    插件使用说明
    token-usage/
      .zcode-plugin/plugin.json    插件 manifest（扩展字段 extension + slots）
      extension/main.mjs           扩展宿主脚本（与 token-status、token-activity 共用同一份源码）
      README.md                    插件使用说明
    token-activity/
      .zcode-plugin/plugin.json    插件 manifest（扩展字段 extension + slots）
      extension/main.mjs           扩展宿主脚本（与 token-status、token-usage 共用同一份源码）
      README.md                    插件使用说明
```

## 维护约定

- 新增插件：在 `plugins/<name>/` 放源码，在根目录 `marketplace.json` 的 `plugins` 数组里追加条目，`source` 用相对仓库根目录的路径（如 `./plugins/token-status`）
- 修改插件：同步递增 `.zcode-plugin/plugin.json` 的 `version` 与 `marketplace.json` 对应条目的 `version`，再提交推送
- `token-status`、`token-usage`、`token-activity` 的 `extension/main.mjs` 是同一份脚本，按插件 ID 区分显示速度、用量还是轮数/步数；改动时三个文件保持同步
- ZCode 端更新：在插件市场的「市场源」里刷新 `plugins-market`，再到插件详情页点「更新」
- 扩展类插件注意：`plugin.json` 的 `extension.engines.zcode` 填的是扩展 API 版本（当前宿主为 `1.4.0`，填 `^1.4.0`），不是 ZCode 应用版本号
- 不要提交密钥、账号或本机绝对路径；插件运行数据由 ZCode 管理

## 许可证

本项目采用 [Apache License 2.0](LICENSE) 开源协议，可自由使用、修改与再分发，需保留版权与许可声明。
