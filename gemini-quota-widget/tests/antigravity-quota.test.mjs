import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeAntigravityUserStatus, createQuotaService } from '../runtime/antigravity-quota.mjs';

const now = Date.parse('2026-11-25T12:00:00Z');

const samplePayload = (overrides = {}) => ({
  userStatus: {
    email: 'tester@example.com',
    userTier: { name: 'Google AI Pro' },
    planStatus: {
      planInfo: { planName: 'Pro', monthlyPromptCredits: 500, monthlyFlowCredits: 100 },
      availablePromptCredits: 480,
      availableFlowCredits: 95,
    },
    cascadeModelConfigData: {
      defaultOverrideModelConfig: { modelOrAlias: { model: 'MODEL_GEMINI_4' } },
      clientModelConfigs: [
        {
          label: 'Gemini 4 Pro',
          modelOrAlias: { model: 'MODEL_GEMINI_4' },
          quotaInfo: { remainingFraction: 0.85, resetTime: '2026-11-25T17:00:00Z' },
        },
        {
          label: 'Gemini 3.8 Flash',
          modelOrAlias: { model: 'MODEL_GEMINI_FLASH' },
          quotaInfo: { remainingFraction: 0.85, resetTime: '2026-11-25T17:00:00Z' },
        },
        {
          label: 'Claude Sonnet',
          modelOrAlias: { model: 'MODEL_CLAUDE_SONNET' },
          quotaInfo: { remainingFraction: 0.9, resetTime: '2026-11-25T18:00:00Z' },
        },
      ],
    },
    ...overrides,
  },
});

test('normalizes Antigravity multi-pool quotas, deduplicates shared Flash pool, and extracts plan credits', () => {
  const data = normalizeAntigravityUserStatus(samplePayload(), now);
  assert.equal(data.available, true);
  assert.deepEqual(data.windows.map(w => [w.limitId, w.remainingPercent]), [
    ['gemini', 85],
    ['third_party', 90],
  ]);
  assert.equal(data.windows[0].label, 'Gemini 额度');
  assert.equal(data.windows[1].label, 'Claude / 第三方额度');
  assert.equal(data.plan.name, 'Google AI Pro');
  assert.equal(data.plan.promptCredits.available, 480);
  assert.equal(data.plan.flowCredits.available, 95);
  assert.ok(data.accountId);
});

test('keeps distinct Flash bucket and preserves proto3 omitted zero remainingFraction', () => {
  const payload = samplePayload();
  payload.userStatus.cascadeModelConfigData.clientModelConfigs = [
    {
      label: 'Gemini 4 Pro',
      modelOrAlias: { model: 'MODEL_GEMINI_4' },
      quotaInfo: { resetTime: '2026-11-25T17:00:00Z' },
    },
    {
      label: 'Gemini 3.8 Flash',
      modelOrAlias: { model: 'MODEL_GEMINI_FLASH' },
      quotaInfo: { remainingFraction: 0.625, resetTime: '2026-11-25T17:30:00Z' },
    },
    {
      label: 'Claude Opus',
      modelOrAlias: { model: 'MODEL_CLAUDE_OPUS' },
      quotaInfo: { remainingFraction: 0.5, resetTime: '2026-11-25T11:00:00Z' },
    },
  ];
  const data = normalizeAntigravityUserStatus(payload, now);
  assert.deepEqual(data.windows.map(w => [w.limitId, w.remainingPercent, w.stale]), [
    ['gemini', 0, false],
    ['gemini_flash', 62.5, false],
    ['third_party', 50, true],
  ]);
  assert.equal(normalizeAntigravityUserStatus({ userStatus: { cascadeModelConfigData: { clientModelConfigs: [] } } }, now).available, false);
});

const sampleSummaryPayload = () => ({
  response: {
    groups: [
      {
        displayName: 'Gemini Models',
        buckets: [
          {
            bucketId: 'gemini-weekly',
            window: 'weekly',
            remainingFraction: 0.9725,
            resetTime: '2026-12-02T12:00:00Z',
          },
          {
            bucketId: 'gemini-5h',
            window: '5h',
            remainingFraction: 0.915,
            resetTime: '2026-11-25T17:20:00Z',
          },
        ],
      },
      {
        displayName: 'Claude and GPT models',
        buckets: [
          {
            bucketId: '3p-weekly',
            window: 'weekly',
            remainingFraction: 0.96,
            resetTime: '2026-12-01T11:45:00Z',
          },
          {
            bucketId: '3p-5h',
            window: '5h',
            remainingFraction: 1,
          },
        ],
      },
    ],
  },
});

test('merges RetrieveUserQuotaSummary 5h and weekly buckets for Gemini and Claude', () => {
  const data = normalizeAntigravityUserStatus(samplePayload(), sampleSummaryPayload(), now);
  assert.equal(data.available, true);
  assert.deepEqual(
    data.windows.map(w => [w.id, w.group, w.limitId, w.label, w.windowDurationMins, w.remainingPercent]),
    [
      ['gemini:5h', 'gemini', 'gemini_5h', 'Gemini 5 小时额度', 300, 91.5],
      ['gemini:weekly', 'gemini', 'gemini_weekly', 'Gemini 每周额度', 10080, 97.25],
      ['third-party:5h', 'third-party', 'third_party_5h', 'Claude 5 小时额度', 300, 100],
      ['third-party:weekly', 'third-party', 'third_party_weekly', 'Claude 每周额度', 10080, 96],
    ],
  );
  const exhausted = sampleSummaryPayload();
  delete exhausted.response.groups[1].buckets[1].remainingFraction;
  exhausted.response.groups[1].buckets[1].resetTime = '2026-11-25T18:00:00Z';
  const zeroCheck = normalizeAntigravityUserStatus(samplePayload(), exhausted, now);
  assert.equal(zeroCheck.windows.find(w => w.id === 'third-party:5h').remainingPercent, 0);
});

test('coalesces concurrent refreshes via setEndpoint and uses TTL cache before marking failures stale', async t => {
  let calls = 0, fail = false;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-quota-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const service = createQuotaService({
    antigravityHome: home,
    env: {},
    clock: () => now,
    postJson: async (url, headers) => {
      calls++;
      assert.match(url, /\/(GetUserStatus|RetrieveUserQuotaSummary)$/);
      assert.equal(headers['x-codeium-csrf-token'], 'secret-csrf');
      if (fail) throw new Error('sensitive internal host 127.0.0.1:9999 failed');
      return url.endsWith('RetrieveUserQuotaSummary') ? sampleSummaryPayload() : samplePayload();
    },
  });
  service.setEndpoint({ lsAddress: '127.0.0.1:11105', csrfToken: 'secret-csrf' });

  const [a, b] = await Promise.all([service.get(), service.get()]);
  assert.deepEqual(a, b);
  assert.equal(a.available, true);
  assert.deepEqual(a.windows.map(w => w.id), ['gemini:5h', 'gemini:weekly', 'third-party:5h', 'third-party:weekly']);
  assert.equal(calls, 2);

  await service.get();
  assert.equal(calls, 2);

  fail = true;
  const stale = await service.get({ force: true });
  assert.equal(stale.available, true);
  assert.ok(stale.windows.every(w => w.stale));
  assert.equal(JSON.stringify(stale).includes('secret-csrf'), false);
  assert.equal(JSON.stringify(stale).includes('9999'), false);
  service.close();
  assert.equal((await service.get()).available, false);
});

test('discovers live hub JSON, merges summary, and falls back gracefully if summary fails', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const daemonDir = path.join(home, 'daemon');
  fs.mkdirSync(daemonDir, { recursive: true });
  fs.writeFileSync(path.join(daemonDir, 'hub_99991.json'), JSON.stringify({ pid: 999999, httpPort: 59991, csrfToken: 'dead' }));
  fs.writeFileSync(path.join(daemonDir, 'hub_11105.json'), JSON.stringify({ pid: process.pid, httpPort: 11105, csrfToken: 'live-csrf' }));

  const seen = [];
  const service = createQuotaService({
    antigravityHome: home,
    env: {},
    pidAlive: pid => pid === process.pid,
    postJson: async (url, headers) => {
      seen.push({ url, csrf: headers['x-codeium-csrf-token'] });
      if (url.endsWith('RetrieveUserQuotaSummary')) throw new Error('summary unsupported');
      return samplePayload();
    },
  });
  const result = await service.get();
  assert.equal(result.available, true);
  assert.deepEqual(result.windows.map(w => w.limitId), ['gemini', 'third_party']);
  assert.equal(seen.length, 2);
  assert.match(seen[0].url, /127\.0\.0\.1:11105.*GetUserStatus$/);
  assert.match(seen[1].url, /127\.0\.0\.1:11105.*RetrieveUserQuotaSummary$/);
  assert.equal(seen[0].csrf, 'live-csrf');
  service.close();
});
