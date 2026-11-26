import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const widgetRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginSource = path.resolve(widgetRoot, '..', 'gemini-quota-plugin-source');

test('Antigravity plugin installer stages manifest, MCP config, hooks, logo, and widget root into target plugin directory', { skip: process.platform !== 'win32' }, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-plugin-install-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'gemini-quota-widget');
  const installer = path.join(pluginSource, 'scripts', 'install-plugin.ps1');
  const shell = path.join(process.env.WINDIR || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const result = spawnSync(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', installer, '-TargetDir', target], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(fs.existsSync(path.join(target, 'plugin.json')));
  assert.ok(fs.existsSync(path.join(target, 'hooks.json')));
  assert.ok(fs.existsSync(path.join(target, 'assets', 'logo.png')));
  const mcp = JSON.parse(fs.readFileSync(path.join(target, 'mcp_config.json'), 'utf8'));
  assert.equal(path.resolve(mcp.mcpServers.gemini_quota_widget.env.GEMINI_QUOTA_WIDGET_ROOT), widgetRoot);
  const savedRoot = JSON.parse(fs.readFileSync(path.join(target, 'runtime', 'widget-root.json'), 'utf8'));
  assert.equal(path.resolve(savedRoot.widgetRoot), widgetRoot);
});
