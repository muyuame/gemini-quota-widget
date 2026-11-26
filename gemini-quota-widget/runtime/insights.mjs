import { pricingSchedule } from './pricing-schedule.mjs';

export function createInsightsService(config) {
  let closed = false;
  async function get() {
    const now = Date.now();
    let c = {};
    try { c = config.resolve(); } catch {}
    const pricing = pricingSchedule(c, now);
    if (closed) {
      return { ok: true, pricing, subscription: { available: false, windows: [], reason: '挂件已停止' }, tokens: null };
    }
    return {
      ok: true,
      pricing,
      tokens: null,
      subscription: {
        available: false,
        windows: [],
        observedAt: null,
        reason: '实时额度通过 Antigravity 本地服务读取',
      },
    };
  }
  return { get, close() { closed = true; } };
}
