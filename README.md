# ZCode 插件市场（Plugins-Market）

ZCode 插件集合，同时作为可添加的本地/GitHub 插件市场清单仓库（`marketplace.json` 位于仓库根目录）。
每个插件源码放在 `plugins/<插件名>/` 下，插件目录名与 `.zcode-plugin/plugin.json` 的 `name` 保持一致。

## 更新记录

| 日期       | 变更内容                                                                       |
| ---------- | ------------------------------------------------------------------------------ |
| 2026-12-24 | 初版：新增「输入框 Token 统计」插件 token-status 0.1.0，建立市场清单与仓库说明 |

## 插件列表

| 插件                              | 版本  | 说明                                                                                              | 源码                   |
| --------------------------------- | ----- | ------------------------------------------------------------------------------------------------- | ---------------------- |
| 输入框 Token 统计（token-status） | 0.1.0 | 在 ZCode 输入框下方状态栏显示实时 token/s 与本对话累计 tokens，悬停查看首字延时、缓存命中率等明细 | `plugins/token-status` |

## 在 ZCode 中安装

1. 打开 **插件市场 → 添加 → 添加插件市场**
2. 填入本仓库地址：`linxunxr/Plugins-Market`（或完整 URL `https://github.com/linxunxr/Plugins-Market`、SSH `git@github.com:linxunxr/Plugins-Market.git`）
3. 进入 **个人 → plugins-market**，找到需要的插件点击安装
4. 安装后在 **设置 → 插件** 管理启用状态；带扩展的插件若提示确认激活，按提示允许

## 目录结构

```text
Plugins-Market/
  marketplace.json                 市场清单：列出 plugins[] 及其相对路径与展示信息
  plugins/
    token-status/
      .zcode-plugin/plugin.json    插件 manifest（扩展字段 extension + slots）
      extension/main.mjs           扩展宿主脚本
      README.md                    插件使用说明
```

## 维护约定

- 新增插件：在 `plugins/<name>/` 放源码，在根目录 `marketplace.json` 的 `plugins` 数组里追加条目，`source` 用相对仓库根目录的路径（如 `./plugins/token-status`）
- 修改插件：同步递增 `.zcode-plugin/plugin.json` 的 `version` 与 `marketplace.json` 对应条目的 `version`，再提交推送
- ZCode 端更新：在插件市场的「市场源」里刷新 `plugins-market`，再到插件详情页点「更新」
- 扩展类插件注意：`plugin.json` 的 `extension.engines.zcode` 填的是扩展 API 版本（当前宿主为 `1.4.0`，填 `^1.4.0`），不是 ZCode 应用版本号
- 不要提交密钥、账号或本机绝对路径；插件运行数据由 ZCode 管理
