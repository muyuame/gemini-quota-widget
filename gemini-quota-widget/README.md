# Antigravity Gemini 额度挂件 · Gemini 娘版

移植自 `gpt-quota-widget`，深度适配 **Google Antigravity**。采用你本地提供的紫蓝星瞳猫耳 Gemini 娘作为默认桌面形象（并内置可选全身立绘），保留原版思考气泡轮廓、字体比例、按压回弹、拖拽吸附、左侧镜像、音效与本地创意工坊机制，将气泡描边升级为 Gemini 极光渐变，主/副额度字体增加彩色流光浮动效果，预置气泡随机文案替换为有梗的反重力与 Gemini 娘日常台词。

## 快速开始

1. **安装 Antigravity 插件**（可选，推荐）：双击 `安装Antigravity插件.cmd`，安装到 `%USERPROFILE%\.gemini\config\plugins\gemini-quota-widget`。开启新对话后即可让助手「启动 Gemini 额度挂件」「查看 Gemini 剩余额度」「停止挂件」，并通过 `PreInvocation` / `Stop` Hook 自动追踪每轮额度变化。
2. **启动桌面挂件**：双击 `启动挂件.cmd`。
   - 首次启动会自动下载并校验 Electron 44.3.0 到 `data/desktop-runtime`。
   - 挂件会自动跟随 **Antigravity** 窗口移动、缩放与最小化；关闭 Antigravity 后待机等待，重新打开会自动恢复。
3. **快捷键与常用操作**：
   - `Ctrl+Alt+G`：显示 / 隐藏挂件（系统托盘右键菜单也可恢复或切换模式）。
   - **左键点击 Gemini 娘**：弹出 / 收起思考气泡（同时显示 **Gemini 5 小时额度** 与 **每周额度** 剩余百分比，彩色流光浮动字体）。
   - **连续点击气泡**：**Gemini 5 小时 + 每周额度** → **Claude 5 小时 + 每周额度**（可在「设置 → 声音与气泡 → 点击气泡切换 Claude 额度」关闭，默认开启） → **有梗的 Gemini 娘随机台词**（或摸头动图） → **关闭**。悬停气泡右上角可点击 `↻` 立即刷新当前页。
   - **右键 Gemini 娘**（或点击悬浮菜单按钮）：打开面板，切换 `概述 / 用量 / 设置`，查看四窗口与模型池详情、开关「点击气泡切换 Claude 额度」、切换独立桌面/跟随 Antigravity、调节尺寸、切换「星眸竖绘 · ZipZipPipe」可选内置形象或导入自定义图片。
   - 双击 `独立桌面模式.cmd`：不依赖 Antigravity 窗口独立显示在桌面；在菜单点击「跟随 Antigravity」可切回跟随模式。
   - 双击 `开启开机自启.cmd` / `关闭开机自启.cmd`：注册 / 移除 Windows 计划任务「`Antigravity Gemini Quota Widget`」（以无黑框 WinExe 守护进程在 `follow-antigravity` 模式下随系统登录后台待命，检测到 Antigravity 窗口打开即自动跟随出现，关闭即隐藏待机）。
   - 双击 `停止挂件.cmd`：停止监测进程与桌面挂件。

## 额度读取原理

- 通过本机 Antigravity LanguageServer 暴露的 `exa.language_server_pb.LanguageServerService/GetUserStatus` 与 `RetrieveUserQuotaSummary` 只读 RPC 获取真实账号配额数据（包含 Gemini 与 Claude / 3P 的 `5h` 与 `weekly` 配额池，以及模型配置和积分信息）：
  - 若由插件 MCP 或生命周期 Hook 触发，直接同步当前会话环境变量中的 `ANTIGRAVITY_LS_ADDRESS` 与 `ANTIGRAVITY_CSRF_TOKEN`。
  - 独立双击 `.cmd` 启动时，自动扫描 `%USERPROFILE%\.gemini\antigravity\daemon\hub_*.json` 中存活的 LanguageServer 实例并发起本机 HTTPS/HTTP 探测。
- 严格区分 `remainingFraction === 0`（proto3 省略默认值但存在 `resetTime` 时识别为 `0%` 剩余）与真实未登录/断网场景，避免误报成 `100%`。

## 鸣谢与许可

- 原开源挂件底座：[@MeteorNOX/DeepSeek-Balance-Whale-Widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)（MIT）
- Codex 原生跟随与透明层适配：[@Yang-huai406/Codex-Whale-Public](https://github.com/Yang-huai406/Codex-Whale-Public)（MIT）
- GPT 挂件版本：`muyuame/gpt-quota-widget`
- 可选立绘 `assets/gemini-portrait.png` 作者 **ZipZipPipe**（`LicenseRef-ZipZipPipe-NC`，[Pixiv #148186519](https://www.pixiv.net/artworks/148186519)，非商用署名）。详见 [PROVENANCE.md](PROVENANCE.md) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
