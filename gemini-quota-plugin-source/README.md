# Gemini 额度挂件 Antigravity 插件

配套 [gemini-quota-widget](../gemini-quota-widget/README.md) 使用的 **Google Antigravity** 本地插件源码。

## 包含能力

1. **MCP 工具（`gemini_quota_widget`）**：
   - `quota_read`：通过 Antigravity 本地 LanguageServer 只读接口查询 Gemini / Flash / Claude 模型池剩余额度与重置时间（不启动挂件窗口，也不泄露凭据）。
   - `quota_widget_status`：查询桌面挂件是否运行、显示以及当前模式（跟随 Antigravity / 独立桌面）。
   - `quota_widget_start`：启动或恢复 Gemini 娘桌面挂件（可指定 `follow-antigravity` 或 `standalone`）。
   - `quota_widget_stop`：停止桌面挂件与后台监测。
2. **生命周期 Hook（`hooks.json`）**：
   - 注册 `PreInvocation` 与 `Stop` 轻量级异步信号（超时 3 秒、不阻塞主流程），在每轮对话前后通知挂件记录账户额度差值，并在气泡弹出「本轮消耗（观测）」。
3. **内置技能（`skills/gemini-quota-widget/SKILL.md`）**：
   - 当用户询问 Gemini / Antigravity 剩余额度或控制桌面挂件时自动引导调用上述工具。

## 安装方法

1. 双击本目录下的 **`安装插件.cmd`**（或相邻目录 `gemini-quota-widget/安装Antigravity插件.cmd`）。
2. 安装脚本会自动将 `plugins/gemini-quota-widget` 安装到 `%USERPROFILE%\.gemini\config\plugins\gemini-quota-widget`，并绑定本机的 `node.exe` 与 `gemini-quota-widget` 绝对路径。
3. 在 Antigravity 开启一个新对话即可生效；测试可直接运行：
   `node --test plugins/gemini-quota-widget/tests/mcp.test.mjs`
