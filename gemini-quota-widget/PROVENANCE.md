# 来源、改编范围与许可说明

本项目是将用户私有仓库 `muyuame/gpt-quota-widget` 移植并深度适配到 **Google Antigravity** 的 **Gemini 额度挂件**（`gemini-quota-widget` + `gemini-quota-plugin-source`）。

## 上游脉络与致谢

- 原始上游桌面挂件框架：[@MeteorNOX/DeepSeek-Balance-Whale-Widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)（MIT License）。
- Codex 桌面透明窗口与原生跟随适配层：[@Yang-huai406/Codex-Whale-Public](https://github.com/Yang-huai406/Codex-Whale-Public)（MIT License），以及 PR #128 贡献者 [@1llysviel](https://github.com/1llysviel)。
- GPT 额度挂件移植基础：用户 `@muyuame` 的 `gpt-quota-widget` 仓库。

## Antigravity 移植与定制内容

- **本地官方额度数据源**：新增 `runtime/antigravity-quota.mjs`，通过 Antigravity LanguageServer 的本地 `exa.language_server_pb.LanguageServerService/GetUserStatus` 接口读取实时配额池（`Gemini`、`Gemini Flash`、`Claude / 第三方`）、套餐积分（Prompt / Flow Credits）与各模型重置时间，兼容 protobuf proto3 对 `0%` 剩余值的省略约定。
- **Antigravity 窗口跟随**：`desktop/WindowApi.cs` 改为识别并吸附 `Antigravity.exe` / `Antigravity IDE.exe` 窗口；热键改为 `Ctrl+Alt+G`；独立 IPC 命名管道为 `\\.\pipe\antigravity-gemini-<hash>`。
- **Gemini 娘立绘与气泡视觉定制**：
  - 默认角色 `assets/gemini.png` 采用用户本地提供的紫蓝渐变猫耳 Gemini 娘立绘；另内置可选立绘 `assets/gemini-portrait.png`（ZipZipPipe `LicenseRef-ZipZipPipe-NC` 非商用署名素材）。
  - 保留原版 `1026×700` 思考气泡 SVG 几何轮廓与内部排版字号（`"Segoe UI","Microsoft YaHei",sans-serif` 及原版 `calc(var(--dshw-u) * ...)` 比例），将气泡外框改为 Gemini 蓝紫粉红极光渐变描边。
  - 主/副额度百分比数字采用 Gemini 彩色渐变流光 + 轻盈浮动动效，并尊重 `prefers-reduced-motion: reduce`。
  - 气泡点击切换的随机文案改为程序员与 Gemini 娘/反重力日常向的有梗文案。
- **Antigravity 插件集成**：配套 `gemini-quota-plugin-source` 提供 MCP 控制工具与 `PreInvocation` / `Stop` 生命周期钩子，可在每轮对话后自动记录本地额度变化并弹出本轮消耗提示。

## 许可边界

| 范围 | 许可与署名 |
| --- | --- |
| 代码与文档 | MIT，保留 `LICENSE` 中上游版权与贡献者声明 |
| `assets/gemini.png` | 用户本地提供素材 |
| `assets/gemini-portrait.png` | `LicenseRef-ZipZipPipe-NC`（作者 ZipZipPipe，非商用需署名，Pixiv 148186519） |
| 其余原挂件图片/动图/音效 | 按上游声明随挂件分发 |
| `vendor/smol-toml` | BSD-3-Clause |
| Electron 与 Chromium | 由安装脚本另行下载并保留其原许可证 |
