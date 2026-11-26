import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { ROOT, DATA_HOME } from '../runtime/paths.mjs';

const output = path.resolve(process.argv[2] || path.join(ROOT, 'qa-output', 'quota-fixture'));
const dataDir = path.resolve(process.argv[3] || path.join(ROOT, 'qa-output', 'quota-fixture-data'));
fs.rmSync(output, { recursive: true, force: true });
fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

const executable = path.join(DATA_HOME, 'desktop-runtime', 'node_modules', 'electron', 'dist', 'electron.exe');
const env = { ...process.env, WHALE_HOME: dataDir, GEMINI_WIDGET_HOME: dataDir, WHALE_DESKTOP_TEST: '1', WHALE_QUOTA_TEST: '1', WHALE_DESKTOP_VERIFY_DIR: output };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(executable, [path.join(ROOT, 'desktop', 'main.cjs'), '--whale-data=' + dataDir], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let stdout = '', stderr = '';
child.stdout.on('data', chunk => { stdout += chunk; });
child.stderr.on('data', chunk => { stderr += chunk; });
const timer = setTimeout(() => child.kill(), 45000);
const [code] = await once(child, 'close');
clearTimeout(timer);

const reportFile = path.join(output, 'quota-desktop.json');
const report = fs.existsSync(reportFile)
  ? JSON.parse(fs.readFileSync(reportFile, 'utf8'))
  : { ok: false, error: `No report generated (code=${code})`, stdout, stderr };
assert.equal(code, 0, JSON.stringify({ code, report, stderr, stdout }));
assert.equal(report.ok, true, JSON.stringify(report));
console.log(JSON.stringify({ ok: true, checks: report.checks, errors: report.errors, screenshot: path.join(output, 'widget-preview.png') }, null, 2));
