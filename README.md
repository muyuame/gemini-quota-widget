# Antigravity Gemini Quota Widget

由 [gpt-quota-widget](https://github.com/muyuame/gpt-quota-widget) 移植并深度适配 **Google Antigravity** 的桌面 **Gemini 娘额度挂件**与配套本地插件。

## 核心特性

- **Gemini 娘桌面伴侣**：默认内置紫蓝星瞳猫耳 Gemini 娘立绘（支持切换内置「星眸竖绘 · ZipZipPipe」立绘或导入自定义 PNG / APNG / GIF 角色），支持 `Ctrl+Alt+G` 快捷键显隐、按压 Q 弹反馈、拖放吸附与靠左自动镜像。
- **原版气泡轮廓 + Gemini 极光视觉**：完整保留原版 `1026×700` 思考气泡形状与排版比例，搭配 Gemini 极光渐变描边、亮紫色对话框文字以及彩色流光浮动百分比数字（尊重系统 `prefers-reduced-motion` 设置）。
- **多页额度与梗文案点击切换**：
  1. **左键点击 Gemini 娘** → 显示 **`Gemini 剩余额度`**（同时展示 **5 小时额度** 与 **每周额度**）。
  2. **点击气泡第 2 次** → 切换 **`Claude 额度`**（展示 **Claude / 第三方 5 小时额度** 与 **每周额度**；可在菜单「设置 → 声音与气泡 → 点击气泡切换 Claude 额度」关闭，默认开启）。
  3. **点击气泡第 3 次** → 展示**有梗的 Gemini 娘 / 反重力预制台词**或摸头动图，再点关闭。
  4. **悬停气泡右上角** → 点击 `↻` 立即刷新当前页面额度；每轮对话结束后自动弹出 **`本轮消耗（观测）`** 提示。
- **无黑框跟随 Antigravity 自启动**：通过独立的 WinExe 守护启动器（`WhaleLauncher` + `supervisor.ps1`）识别并吸附 `Antigravity.exe` / `Antigravity IDE.exe` 窗口；开启自启后随 Windows 登录在后台待命，检测到 Antigravity 打开即自动显现、关闭即待机隐藏。
- **Antigravity 插件集成**：内置 `gemini_quota_widget` MCP 工具（`quota_read`、`quota_widget_status`、`quota_widget_start`、`quota_widget_stop`）、`PreInvocation` / `Stop` Hook 与 Skill 引导。

## 目录结构

| 目录 | 说明 | 文档 |
| --- | --- | --- |
| `gemini-quota-widget/` | Electron 桌面悬浮挂件、原生窗口跟随、设置面板与前端气泡视图 | [使用与架构说明](gemini-quota-widget/README.md) |
| `gemini-quota-plugin-source/` | Antigravity 本地插件源码（MCP 服务、生命周期 Hook 与技能） | [插件说明](gemini-quota-plugin-source/README.md) |

## 快速开始

### 1. 环境要求

- Windows 10 / 11（桌面悬浮与窗口跟随依赖 Windows 原生接口与 PowerShell）
- Node.js 24+

### 2. 安装 Antigravity 插件（推荐）

双击运行以下任一脚本，即可把插件安装到 `%USERPROFILE%\.gemini\config\plugins\gemini-quota-widget`：

- `gemini-quota-widget\安装Antigravity插件.cmd`
- `gemini-quota-plugin-source\安装插件.cmd`

安装后在 Antigravity 新开对话即可让助手读取实时额度或控制挂件，并自动记录每轮对话的配额变化。

### 3. 启动桌面挂件与跟随自启

进入 `gemini-quota-widget/` 目录：

- **开启跟随 Antigravity 开机自启（推荐）**：双击 `开启开机自启.cmd`（注册无黑框 WinExe 计划任务 `Antigravity Gemini Quota Widget` 并立即在后台启动跟随，无需每次手动开）。
- **手动启动（跟随模式）**：双击 `启动挂件.cmd`（首次运行会自动安装 Electron 桌面运行时到 `data/desktop-runtime/`）。
- **独立桌面常驻模式**：双击 `独立桌面模式.cmd`（不依赖 Antigravity 窗口独立显示；可在右键菜单点击「跟随 Antigravity」切回）。
- **停止挂件 / 关闭开机自启**：分别双击 `停止挂件.cmd` 与 `关闭开机自启.cmd`。

## 本地额度读取原理

- 挂件通过本机 Antigravity LanguageServer 暴露的只读接口 `exa.language_server_pb.LanguageServerService/GetUserStatus` 与 `RetrieveUserQuotaSummary` 获取实时账号配额池（Gemini 与 Claude / 3P 的 `5h` / `weekly` 窗口、模型明细与 Prompt / Flow Credits 信息）。
- 全程在本地 `127.0.0.1` / 命名管道（`\\.\pipe\antigravity-gemini-<hash>`）通讯，不读取或外传聊天内容，不持久化任何密钥或凭据。

## 运行测试

```powershell
# 挂件核心与安全性单元测试
cd gemini-quota-widget
npm test

# Electron 气泡视觉与多页切换烟测
node tests/quota-smoke.mjs

# Electron 桌面渲染与系统审计烟测
node tests/desktop-audit-smoke.mjs

# 插件 MCP 单元测试
cd ..\gemini-quota-plugin-source
node --test plugins/gemini-quota-widget/tests/mcp.test.mjs
```

## 鸣谢与许可

- 代码与文档采用 **MIT License**，完整上游版权与贡献者声明见 [LICENSE](gemini-quota-widget/LICENSE)。
- 移植基础与上游致谢：
  - [@MeteorNOX/DeepSeek-Balance-Whale-Widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)（MIT）
  - [@Yang-huai406/Codex-Whale-Public](https://github.com/Yang-huai406/Codex-Whale-Public)（MIT）
  - `muyuame/gpt-quota-widget`
- 美术素材与第三方依赖许可说明见 [PROVENANCE.md](gemini-quota-widget/PROVENANCE.md) 与 [THIRD_PARTY_NOTICES.md](gemini-quota-widget/THIRD_PARTY_NOTICES.md)（其中内置可选立绘 `assets/gemini-portrait.png` 作者为 **ZipZipPipe**，采用 `LicenseRef-ZipZipPipe-NC` 非商用署名许可）。
