import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PLUGIN_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

function resolveWidgetRoot() {
  const candidates = [process.env.GEMINI_QUOTA_WIDGET_ROOT, process.env.GPT_QUOTA_WIDGET_ROOT];
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'runtime', 'widget-root.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (saved?.widgetRoot) candidates.push(saved.widgetRoot);
  } catch {}
  candidates.push(path.resolve(PLUGIN_ROOT, '..', '..', '..', 'gemini-quota-widget'));
  candidates.push(path.resolve(PLUGIN_ROOT, '..', '..', 'gemini-quota-widget'));
  for (const candidate of candidates) {
    if (!candidate) continue;
    const resolved = path.resolve(candidate);
    if (fs.existsSync(path.join(resolved, 'runtime', 'bridge.mjs'))) return resolved;
  }
  return null;
}

async function readStdin() {
  if (process.stdin.isTTY) return {};
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

async function main() {
  const phase = process.argv[2] === 'stop' ? 'end' : 'begin';
  const payload = await readStdin();
  const widgetRoot = resolveWidgetRoot();
  if (!widgetRoot) return;
  const dataDir = path.join(widgetRoot, 'data');
  if (!fs.existsSync(path.join(dataDir, 'runtime.json'))) return;

  try {
    const bridge = await import(pathToFileURL(path.join(widgetRoot, 'runtime', 'bridge.mjs')).href);
    const id = String(payload.conversationId || '');
    if (!id) return;
    await bridge.bridgeRequest('/internal/turn-event', {
      dataDir,
      method: 'POST',
      timeoutMs: 600,
      body: {
        event: phase,
        id,
        terminationReason: payload.terminationReason || '',
        lsAddress: process.env.ANTIGRAVITY_LS_ADDRESS || '',
        csrfToken: process.env.ANTIGRAVITY_CSRF_TOKEN || '',
        ts: Date.now(),
      },
    });
  } catch {}
}

await main().catch(() => {});
process.stdout.write('{}\n');
