---
name: gemini-quota-widget
description: Query live Antigravity Gemini / Flash / Claude quota pools and control the Gemini-chan desktop quota widget when the user asks about remaining Antigravity quota or wants to show, hide, or stop the widget.
---

# Gemini 额度挂件控制指南

当用户询问 Antigravity / Gemini 剩余额度，或要求启动、查看状态、切换显示模式或关闭 **Gemini 额度挂件** 时，优先使用 `gemini_quota_widget` MCP 工具：

1. **查询剩余额度**：调用 `quota_read`。
   - 需要最新数据时传 `{ "refresh": true }`。
   - 汇总返回结果中的 `subscription.windows`（各配额池剩余百分比与重置时间 `resetsAt`）以及 `subscription.plan`（订阅方案与 Prompt/Flow Credits）。
   - 该调用纯只读，不会弹出桌面挂件窗口，也不会访问或泄漏任何凭证。
2. **启动或切屏**：调用 `quota_widget_start`。
   - 跟随 Antigravity 窗口：`{ "mode": "follow-antigravity" }`。
   - 独立桌面常驻：`{ "mode": "standalone" }`。
   - 不传 `mode` 则保留用户上次保存的模式与立绘/气泡设置。
3. **查看状态 / 停止挂件**：分别调用 `quota_widget_status` 与 `quota_widget_stop`。
