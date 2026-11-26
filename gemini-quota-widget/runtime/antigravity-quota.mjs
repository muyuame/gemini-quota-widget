import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { ANTIGRAVITY_HOME } from './paths.mjs';

const clampPercent = value => Math.max(0, Math.min(100, value));
const roundPercent = value => Math.round(clampPercent(value) * 10000) / 10000;
const isPidAlive = pid => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error?.code === 'EPERM'; }
};

function classifyModel(model) {
  const id = String(model?.modelId || model?.modelOrAlias?.model || '').toLowerCase();
  const label = String(model?.label || '').toLowerCase();
  const combined = `${id} ${label}`;
  if (/claude|anthropic|gpt|openai/.test(combined)) return 'third-party';
  if (/flash/.test(combined)) return 'gemini-flash';
  return 'gemini';
}

function parseQuotaEntry(model) {
  const info = model?.quotaInfo;
  if (!info || typeof info !== 'object') return null;
  const resetMs = info.resetTime ? Date.parse(info.resetTime) : NaN;
  const resetsAt = Number.isFinite(resetMs) ? resetMs : null;
  let remainingFraction = null;
  if (typeof info.remainingFraction === 'number' && Number.isFinite(info.remainingFraction)) {
    remainingFraction = Math.max(0, Math.min(1, info.remainingFraction));
  } else if (resetsAt !== null) {
    // Protobuf proto3 omits zero scalar defaults when remainingFraction == 0.
    remainingFraction = 0;
  }
  if (remainingFraction === null) return null;
  const remainingPercent = roundPercent(remainingFraction * 100);
  const usedPercent = roundPercent(100 - remainingPercent);
  return {
    label: String(model.label || model.modelId || 'Unknown Model'),
    modelId: String(model.modelId || model.modelOrAlias?.model || ''),
    model: String(model.modelOrAlias?.model || ''),
    group: classifyModel(model),
    remainingFraction,
    remainingPercent,
    usedPercent,
    resetsAt,
    resetTime: info.resetTime || null,
  };
}

function poolKey(item) {
  return `${Math.round(item.remainingPercent * 1000)}:${item.resetsAt ?? 'none'}`;
}

function parseSummaryGroups(summaryPayload, now) {
  const groups = summaryPayload?.response?.groups || summaryPayload?.groups;
  if (!Array.isArray(groups) || !groups.length) return null;

  const parsed = { gemini: { '5h': [], weekly: [] }, 'third-party': { '5h': [], weekly: [] } };
  for (const group of groups) {
    const groupText = `${group?.id || ''} ${group?.displayName || ''} ${group?.description || ''}`.toLowerCase();
    for (const bucket of group?.buckets || []) {
      const bucketText = `${bucket?.bucketId || ''} ${bucket?.displayName || ''} ${bucket?.window || ''}`.toLowerCase();
      const targetGroup = /3p|claude|anthropic|gpt|openai|third[-_ ]?party/.test(`${groupText} ${bucketText}`)
        ? 'third-party'
        : 'gemini';
      const cadence = /weekly|7d|week/.test(`${bucket?.window || ''} ${bucketText}`)
        ? 'weekly'
        : /5h|5[- ]?hour|session/.test(`${bucket?.window || ''} ${bucketText}`)
          ? '5h'
          : null;
      if (!cadence) continue;

      const resetMs = bucket?.resetTime ? Date.parse(bucket.resetTime) : NaN;
      const resetsAt = Number.isFinite(resetMs) ? resetMs : null;
      let remainingFraction = null;
      if (typeof bucket?.remainingFraction === 'number' && Number.isFinite(bucket.remainingFraction)) {
        remainingFraction = Math.max(0, Math.min(1, bucket.remainingFraction));
      } else if (resetsAt !== null || /hit your|limit reached|exhausted/i.test(String(bucket?.description || ''))) {
        remainingFraction = 0;
      }
      if (remainingFraction === null) continue;

      const remainingPercent = roundPercent(remainingFraction * 100);
      parsed[targetGroup][cadence].push({
        bucketId: String(bucket?.bucketId || `${targetGroup}-${cadence}`),
        remainingPercent,
        usedPercent: roundPercent(100 - remainingPercent),
        windowDurationMins: cadence === 'weekly' ? 10080 : 300,
        resetsAt,
        stale: resetsAt !== null && resetsAt <= now,
      });
    }
  }

  const pickBucket = (list, preferredId) => {
    if (!list.length) return null;
    const exact = list.find(b => b.bucketId.toLowerCase() === preferredId);
    if (exact) return exact;
    return [...list].sort((a, b) => a.remainingPercent - b.remainingPercent)[0];
  };

  return {
    gemini5h: pickBucket(parsed.gemini['5h'], 'gemini-5h'),
    geminiWeekly: pickBucket(parsed.gemini.weekly, 'gemini-weekly'),
    thirdParty5h: pickBucket(parsed['third-party']['5h'], '3p-5h'),
    thirdPartyWeekly: pickBucket(parsed['third-party'].weekly, '3p-weekly'),
  };
}

export function normalizeAntigravityUserStatus(payload, summaryPayload = null, now = Date.now()) {
  if (typeof summaryPayload === 'number') {
    now = summaryPayload;
    summaryPayload = null;
  }
  const summary = parseSummaryGroups(summaryPayload || payload?.summary || null, now);
  const userStatus = payload?.userStatus || payload || {};
  const configs = userStatus?.cascadeModelConfigData?.clientModelConfigs;
  const parsedModels = Array.isArray(configs) ? configs.map(parseQuotaEntry).filter(Boolean) : [];
  const defaultModelId = userStatus?.cascadeModelConfigData?.defaultOverrideModelConfig?.modelOrAlias?.model || '';

  const geminiMain = parsedModels.filter(m => m.group === 'gemini');
  const geminiFlash = parsedModels.filter(m => m.group === 'gemini-flash');
  const thirdParty = parsedModels.filter(m => m.group === 'third-party');

  const pickRepresentative = (list, preferModel = '') => {
    if (!list.length) return null;
    if (preferModel) {
      const exact = list.find(m => m.model === preferModel || m.modelId === preferModel);
      if (exact) return exact;
    }
    // Prefer the most constrained bucket if multiple sub-pools exist.
    return [...list].sort((a, b) => a.remainingPercent - b.remainingPercent)[0];
  };

  const windows = [];
  const primaryGemini = pickRepresentative(geminiMain.length ? geminiMain : geminiFlash, defaultModelId);
  const flashPool = pickRepresentative(geminiFlash);
  const flashDistinct = Boolean(
    primaryGemini &&
    flashPool &&
    poolKey(primaryGemini) !== poolKey(flashPool),
  );
  const hasSummaryGemini = Boolean(summary?.gemini5h || summary?.geminiWeekly);
  const hasSummaryThirdParty = Boolean(summary?.thirdParty5h || summary?.thirdPartyWeekly);

  const gemini5hSource = summary?.gemini5h || (primaryGemini ? { ...primaryGemini, windowDurationMins: 300 } : null);
  if (gemini5hSource) {
    windows.push({
      id: hasSummaryGemini ? 'gemini:5h' : 'gemini:primary',
      group: 'gemini',
      limitId: hasSummaryGemini ? 'gemini_5h' : 'gemini',
      limitName: hasSummaryGemini ? 'Gemini 5 小时' : (flashDistinct ? 'Gemini Pro / 4' : 'Gemini'),
      label: hasSummaryGemini ? 'Gemini 5 小时额度' : (flashDistinct ? 'Gemini Pro / 4 额度' : 'Gemini 额度'),
      usedPercent: gemini5hSource.usedPercent,
      remainingPercent: gemini5hSource.remainingPercent,
      windowDurationMins: 300,
      resetsAt: gemini5hSource.resetsAt,
      observedAt: now,
      stale: gemini5hSource.resetsAt !== null && gemini5hSource.resetsAt <= now,
    });
  }

  if (summary?.geminiWeekly) {
    windows.push({
      id: 'gemini:weekly',
      group: 'gemini',
      limitId: 'gemini_weekly',
      limitName: 'Gemini 每周',
      label: 'Gemini 每周额度',
      usedPercent: summary.geminiWeekly.usedPercent,
      remainingPercent: summary.geminiWeekly.remainingPercent,
      windowDurationMins: 10080,
      resetsAt: summary.geminiWeekly.resetsAt,
      observedAt: now,
      stale: summary.geminiWeekly.resetsAt !== null && summary.geminiWeekly.resetsAt <= now,
    });
  }

  if (flashDistinct && flashPool && !summary?.geminiWeekly) {
    windows.push({
      id: 'gemini:flash',
      group: 'gemini-flash',
      limitId: 'gemini_flash',
      limitName: 'Gemini Flash',
      label: 'Gemini Flash 额度',
      usedPercent: flashPool.usedPercent,
      remainingPercent: flashPool.remainingPercent,
      windowDurationMins: 300,
      resetsAt: flashPool.resetsAt,
      observedAt: now,
      stale: flashPool.resetsAt !== null && flashPool.resetsAt <= now,
    });
  }

  const thirdPartyPool = pickRepresentative(thirdParty);
  const thirdParty5hSource = summary?.thirdParty5h || (thirdPartyPool ? { ...thirdPartyPool, windowDurationMins: 300 } : null);
  if (thirdParty5hSource) {
    windows.push({
      id: hasSummaryThirdParty ? 'third-party:5h' : 'third-party:primary',
      group: 'third-party',
      limitId: hasSummaryThirdParty ? 'third_party_5h' : 'third_party',
      limitName: hasSummaryThirdParty ? 'Claude 5 小时' : 'Claude / 第三方',
      label: hasSummaryThirdParty ? 'Claude 5 小时额度' : 'Claude / 第三方额度',
      usedPercent: thirdParty5hSource.usedPercent,
      remainingPercent: thirdParty5hSource.remainingPercent,
      windowDurationMins: 300,
      resetsAt: thirdParty5hSource.resetsAt,
      observedAt: now,
      stale: thirdParty5hSource.resetsAt !== null && thirdParty5hSource.resetsAt <= now,
    });
  }

  if (summary?.thirdPartyWeekly) {
    windows.push({
      id: 'third-party:weekly',
      group: 'third-party',
      limitId: 'third_party_weekly',
      limitName: 'Claude 每周',
      label: 'Claude 每周额度',
      usedPercent: summary.thirdPartyWeekly.usedPercent,
      remainingPercent: summary.thirdPartyWeekly.remainingPercent,
      windowDurationMins: 10080,
      resetsAt: summary.thirdPartyWeekly.resetsAt,
      observedAt: now,
      stale: summary.thirdPartyWeekly.resetsAt !== null && summary.thirdPartyWeekly.resetsAt <= now,
    });
  }

  const planInfo = userStatus?.planStatus?.planInfo || {};
  const userTier = userStatus?.userTier || {};
  const plan = {
    name: String(userTier.name || planInfo.planName || ''),
    planName: String(planInfo.planName || ''),
    teamsTier: String(planInfo.teamsTier || ''),
    promptCredits: typeof userStatus?.planStatus?.availablePromptCredits === 'number'
      ? {
          available: userStatus.planStatus.availablePromptCredits,
          monthly: typeof planInfo.monthlyPromptCredits === 'number' ? planInfo.monthlyPromptCredits : null,
        }
      : null,
    flowCredits: typeof userStatus?.planStatus?.availableFlowCredits === 'number'
      ? {
          available: userStatus.planStatus.availableFlowCredits,
          monthly: typeof planInfo.monthlyFlowCredits === 'number' ? planInfo.monthlyFlowCredits : null,
        }
      : null,
  };

  const identitySeed = String(userStatus?.email || userStatus?.name || '');
  const accountId = identitySeed ? createHash('sha256').update(identitySeed).digest('hex').slice(0, 16) : '';

  return {
    available: windows.length > 0,
    windows,
    models: parsedModels.map(({ label, modelId, group, remainingPercent, usedPercent, resetsAt }) => ({
      label,
      modelId,
      group,
      remainingPercent,
      usedPercent,
      resetsAt,
    })),
    plan,
    accountId,
    observedAt: windows.length ? now : null,
    source: 'antigravity-language-server',
    reason: windows.length
      ? '来自 Antigravity 官方本地额度接口'
      : '尚未检测到可用的 Antigravity 额度信息，请确认已在 Antigravity 中登录账号。',
  };
}

function readDaemonHubs(antigravityHome, pidAlive = isPidAlive) {
  const daemonDir = path.join(antigravityHome, 'daemon');
  let entries;
  try {
    entries = fs.readdirSync(daemonDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const hubs = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/^hub_\d+\.json$/i.test(entry.name)) continue;
    const file = path.join(daemonDir, entry.name);
    try {
      const stat = fs.statSync(file);
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      const pid = Number(parsed?.pid);
      const httpPort = Number(parsed?.httpPort);
      const httpsPort = Number(parsed?.httpsPort);
      const csrfToken = typeof parsed?.csrfToken === 'string' ? parsed.csrfToken : '';
      if (!csrfToken || (!Number.isSafeInteger(httpPort) && !Number.isSafeInteger(httpsPort))) continue;
      if (!pidAlive(pid)) continue;
      hubs.push({
        pid,
        httpPort: Number.isSafeInteger(httpPort) && httpPort > 0 ? httpPort : null,
        httpsPort: Number.isSafeInteger(httpsPort) && httpsPort > 0 ? httpsPort : null,
        csrfToken,
        lsVersion: String(parsed?.lsVersion || ''),
        mtimeMs: stat.mtimeMs,
      });
    } catch { /* Ignore unreadable or half-written hub files */ }
  }
  return hubs.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function defaultPostJson(urlString, headers, body, timeoutMs) {
  const target = new URL(urlString);
  const payload = JSON.stringify(body);
  const isHttps = target.protocol === 'https:';
  const transport = isHttps ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: target.pathname + target.search,
        method: 'POST',
        headers: {
          ...headers,
          'Content-Length': String(Buffer.byteLength(payload)),
        },
        ...(isHttps ? { rejectUnauthorized: false } : {}),
        timeout: timeoutMs,
      },
      res => {
        const chunks = [];
        let size = 0;
        res.on('data', chunk => {
          size += chunk.length;
          if (size > 4 * 1024 * 1024) {
            req.destroy(new Error('rpc-oversized'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 500) >= 400) {
            reject(new Error(`rpc-http-${res.statusCode || 500}`));
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch {
            reject(new Error('rpc-invalid-json'));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('rpc-timeout')));
    req.on('error', err => reject(err));
    req.end(payload);
  });
}

export function createQuotaService({
  antigravityHome = ANTIGRAVITY_HOME,
  env = process.env,
  postJson = defaultPostJson,
  pidAlive = isPidAlive,
  clock = Date.now,
  ttlMs = 60000,
  timeoutMs = 8000,
} = {}) {
  let cache = null, pending = null, closed = false, identity = '';
  let pushedEndpoint = null;

  function setEndpoint({ lsAddress, csrfToken } = {}) {
    if (typeof lsAddress === 'string' && lsAddress.trim() && typeof csrfToken === 'string' && csrfToken.trim()) {
      pushedEndpoint = { lsAddress: lsAddress.trim(), csrfToken: csrfToken.trim(), updatedAt: clock() };
      return true;
    }
    return false;
  }

  function candidateEndpoints() {
    const candidates = [];
    const seen = new Set();
    const pushCandidate = (url, csrfToken, tag) => {
      const key = `${url}|${csrfToken}`;
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push({ url, csrfToken, tag });
    };

    const addAddress = (addr, token, tag) => {
      if (!addr || !token) return;
      const clean = addr.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(clean)) return;
      pushCandidate(`http://${clean}/exa.language_server_pb.LanguageServerService/GetUserStatus`, token, tag);
    };

    if (pushedEndpoint) addAddress(pushedEndpoint.lsAddress, pushedEndpoint.csrfToken, 'pushed');
    if (env.ANTIGRAVITY_LS_ADDRESS && env.ANTIGRAVITY_CSRF_TOKEN) {
      addAddress(env.ANTIGRAVITY_LS_ADDRESS, env.ANTIGRAVITY_CSRF_TOKEN, 'env');
    }
    for (const hub of readDaemonHubs(antigravityHome, pidAlive)) {
      if (hub.httpPort) {
        pushCandidate(`http://127.0.0.1:${hub.httpPort}/exa.language_server_pb.LanguageServerService/GetUserStatus`, hub.csrfToken, `hub-${hub.pid}`);
      }
      if (hub.httpsPort) {
        pushCandidate(`https://127.0.0.1:${hub.httpsPort}/exa.language_server_pb.LanguageServerService/GetUserStatus`, hub.csrfToken, `hub-tls-${hub.pid}`);
      }
    }
    return candidates;
  }

  const currentStamp = () => {
    const hubs = readDaemonHubs(antigravityHome, pidAlive);
    const hubPart = hubs.map(h => `${h.pid}:${h.httpPort || h.httpsPort}`).join(',');
    const envPart = env.ANTIGRAVITY_LS_ADDRESS || pushedEndpoint?.lsAddress || '';
    const acctPart = cache?.value?.accountId || '';
    return `${hubPart}|${envPart}|${acctPart}`;
  };

  async function readRpc() {
    const endpoints = candidateEndpoints();
    if (!endpoints.length) throw new Error('antigravity-unavailable');
    let lastError = null;
    const rpcBody = { metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'en' } };
    for (const ep of endpoints) {
      if (closed) throw new Error('closed');
      const headers = {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-codeium-csrf-token': ep.csrfToken,
      };
      try {
        const statusResult = await postJson(ep.url, headers, rpcBody, timeoutMs);
        const summaryUrl = ep.url.replace(/\/GetUserStatus$/, '/RetrieveUserQuotaSummary');
        const summaryResult = summaryUrl !== ep.url
          ? await postJson(summaryUrl, headers, rpcBody, timeoutMs).catch(() => null)
          : null;
        return { statusResult, summaryResult };
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('quota-unavailable');
  }

  async function get({ force = false } = {}) {
    if (closed) return { available: false, windows: [], models: [], plan: null, reason: '挂件已停止' };
    const stamp = currentStamp();
    if (identity && identity.split('|')[2] && stamp.split('|')[0] === '' && stamp.split('|')[1] === '') {
      // Antigravity exited; keep cached values flagged stale on failure below.
    }
    if (!force && cache && clock() - cache.fetchedAt < ttlMs && cache.value.available) {
      return cache.value;
    }
    if (pending) return pending;
    pending = (async () => {
      try {
        const { statusResult, summaryResult } = await readRpc();
        if (closed) return { available: false, windows: [], models: [], plan: null, reason: '挂件已停止' };
        const value = normalizeAntigravityUserStatus(statusResult, summaryResult, clock());
        if (identity && value.accountId && identity.split('|')[2] && identity.split('|')[2] !== value.accountId) {
          cache = null;
        }
        identity = `${currentStamp().split('|').slice(0, 2).join('|')}|${value.accountId || ''}`;
        cache = { fetchedAt: clock(), value };
        return value;
      } catch {
        const canKeepCache = cache && cache.value.available;
        const value = canKeepCache
          ? {
              ...cache.value,
              windows: cache.value.windows.map(w => ({ ...w, stale: true })),
              reason: '暂时无法刷新，显示上次成功读取的额度。',
            }
          : {
              available: false,
              windows: [],
              models: [],
              plan: null,
              observedAt: null,
              source: 'antigravity-language-server',
              reason: '暂时无法读取 Antigravity 额度，请确认 Antigravity 已启动并登录账号后刷新。',
            };
        cache = { fetchedAt: clock(), value };
        return value;
      }
    })().finally(() => { pending = null; });
    return pending;
  }

  return {
    get,
    setEndpoint,
    identity() { return cache?.value?.accountId || currentStamp(); },
    peek() { return cache ? cache.value : null; },
    close() { closed = true; cache = null; pushedEndpoint = null; },
  };
}
