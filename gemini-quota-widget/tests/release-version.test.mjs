import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../runtime/paths.mjs';

test('widget package metadata and runtime version match Antigravity plugin bundle', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(new URL('../../gemini-quota-plugin-source/plugins/gemini-quota-widget/plugin.json', import.meta.url), 'utf8'));
  const allowedKeys = new Set(['name', 'displayName', 'description', 'version', 'author', 'homepage', 'repository', 'logo', 'suggestedPrompts', 'disabled']);
  assert.equal(pkg.name, 'gemini-quota-widget');
  assert.equal(pkg.version, VERSION);
  assert.equal(manifest.version, VERSION);
  assert.equal(manifest.name, 'gemini-quota-widget');
  for (const key of Object.keys(manifest)) assert.ok(allowedKeys.has(key), `unexpected plugin.json key: ${key}`);
  assert.ok(fs.existsSync(new URL('../../gemini-quota-plugin-source/plugins/gemini-quota-widget/' + manifest.logo, import.meta.url)));
  const skill = fs.readFileSync(new URL('../../gemini-quota-plugin-source/plugins/gemini-quota-widget/skills/gemini-quota-widget/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /quota_read/);
  assert.match(skill, /quota_widget_start/);
});
