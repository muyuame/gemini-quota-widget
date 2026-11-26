(() => {
  'use strict';
  function text(parent, tag, value) { const el = document.createElement(tag); el.textContent = value; parent.append(el); return el; }
  function time(value) { if (!value) return '未知'; const d = new Date(typeof value === 'number' && value < 1e12 ? value * 1000 : value); return Number.isFinite(d.getTime()) ? d.toLocaleString() : '未知'; }
  function switchDesktop(command) {
    const expected=command==='desktop'?'standalone':'follow-antigravity';
    return new Promise((resolve,reject)=>{
      const clean=()=>{clearTimeout(timer);window.removeEventListener('whale-desktop-mode',done);};
      const done=e=>{if(e.detail===expected){clean();requestAnimationFrame(()=>requestAnimationFrame(resolve));}};
      const timer=setTimeout(()=>{clean();reject(Error('切换尚未完成，请稍后重试或查看运行状态'));},8000);
      window.addEventListener('whale-desktop-mode',done);
      window.dispatchEvent(new Event('whale-mode-changing'));
      Promise.resolve(window.whaleDesktop.command(command)).then(result=>{if(result===false||result?.ok===false){clean();reject(Error('切换未完成'));}},e=>{clean();reject(e);});
    });
  }
  function open() {
    const dialog = document.createElement('dialog'); dialog.className = 'whale-v3-dialog';
    text(dialog, 'h2', window.WhaleAccountView?.mode==='subscription'?'会员额度详情':'DeepSeek 峰谷'); const content = document.createElement('div'); dialog.append(content);
    const actions = document.createElement('div'); actions.className = 'dialog-actions'; const refresh = text(actions, 'button', '刷新'), close = text(actions, 'button', '关闭'); dialog.append(actions);
    let generation = 0;
    async function load() {
      const own = ++generation; refresh.disabled = true; content.replaceChildren(); text(content, 'p', '正在读取…');
      try {
        const response = await fetch('/api/insights', { cache: 'no-store' }); if (!response.ok) throw Error('暂时无法读取额度'); const data = await response.json();
        if (own !== generation || !dialog.isConnected) return; content.replaceChildren(); const sub = data.subscription || {};
        if(window.WhaleAccountView?.mode!=='subscription') {
          const p=data.pricing||{};
          if(p.visible){text(content,'p',p.phase==='peak'?'当前为高峰期':p.phase==='off-peak'?'当前为谷期':'规则待更新');text(content,'p','下次切换：'+time(p.nextChangeAt));text(content,'p',p.note||'');}
          else text(content,'p','当前 API 没有适用的峰谷时段。');
          return;
        }
        text(content, 'h3', 'Antigravity 订阅额度');
        if (!sub.available) text(content, 'p', sub.reason || '暂无可用订阅额度记录。请确认已在 Antigravity 中登录账号后刷新。');
        const plan = sub.plan || {};
        if (plan.name || plan.planName) text(content, 'p', '当前订阅方案：' + (plan.name || plan.planName));
        if (plan.promptCredits) text(content, 'p', `Prompt Credits：${plan.promptCredits.available}${plan.promptCredits.monthly !== null ? ' / ' + plan.promptCredits.monthly : ''}`);
        if (plan.flowCredits) text(content, 'p', `Flow Credits：${plan.flowCredits.available}${plan.flowCredits.monthly !== null ? ' / ' + plan.flowCredits.monthly : ''}`);
        for (const item of sub.windows || []) {
          const box = document.createElement('section'); content.append(box);
          const remainingVal = Number.isFinite(Number(item.remainingPercent)) ? Number(item.remainingPercent) : (item.usedPercent !== null && item.usedPercent !== undefined && Number.isFinite(Number(item.usedPercent)) ? Math.max(0, 100 - Number(item.usedPercent)) : null);
          const usedVal = remainingVal === null ? null : Math.max(0, 100 - remainingVal);
          text(box, 'strong', item.label || window.WhaleAccountView.quotaLabel(item));
          text(box, 'p', remainingVal !== null ? `剩余 ${remainingVal.toFixed(1)}% · 已用 ${usedVal.toFixed(1)}%${item.stale ? '（数据已过期）' : ''}` : '额度比例未知');
          if (remainingVal !== null) { const progress = document.createElement('progress'); progress.max = 100; progress.value = Math.max(0, Math.min(100, remainingVal)); progress.setAttribute('aria-label', item.label || '额度'); box.append(progress); }
          text(box, 'p', '重置时间：' + time(item.resetsAt));
        }
        const models = Array.isArray(sub.models) ? sub.models : [];
        if (models.length) {
          text(content, 'h3', '模型池明细');
          for (const model of models) {
            const pct = Number.isFinite(Number(model.remainingPercent)) ? `${Number(model.remainingPercent).toFixed(1)}%` : '未知';
            text(content, 'p', `${model.label || model.modelId}：剩余 ${pct} · 重置：${time(model.resetsAt)}`);
          }
        }
        text(content, 'small', '额度数据直接读取自 Antigravity 本地 LanguageServer 服务。同一模型组可能共享同一个配额池。');
      } catch (error) { if (own === generation) { content.replaceChildren(); text(content, 'p', error.message || '读取失败，请稍后重试'); } }
      finally { if (own === generation) refresh.disabled = false; }
    }
    refresh.onclick = load; close.onclick = () => dialog.close(); dialog.onclose = () => { generation++; dialog.remove(); }; document.body.append(dialog); dialog.showModal(); load();
  }
  const menu = document.querySelector('.dshwv-menu');
  if (menu) {
    const container = menu.querySelector('.dshwv-menu-root') || menu.firstElementChild || menu;
    const row = document.createElement('div'); row.className = 'dshwv-menu-row';
    const feedback = text(row, 'button', '音效与手感'), insights = text(row, 'button', '会员额度详情'); feedback.className = insights.className = 'dshwv-sound';
    feedback.onclick = () => window.WhaleFeedback.open(); insights.onclick = open; container.append(row);
    const accountModeChanged=async()=>{
      const member=window.WhaleAccountView?.mode==='subscription';insights.textContent=member?'会员额度详情':'峰谷时段';insights.hidden=!member;
      if(!member){try{const p=await fetch('/api/pricing').then(r=>r.json());if(window.WhaleAccountView?.mode!=='subscription')insights.hidden=!p.visible;}catch{}}
    };
    accountModeChanged(); window.addEventListener('whale-account-view',accountModeChanged);setInterval(accountModeChanged,60000);
    if (window.whaleDesktop?.command) {
      const modeRow = document.createElement('div'); modeRow.className = 'dshwv-menu-row';
      for (const [command, label] of [['desktop', '进入桌面'], ['follow', '跟随 Antigravity']]) {
        const button = text(modeRow, 'button', label); button.className = 'dshwv-sound';
        button.onclick = async () => { button.disabled=true; try { await switchDesktop(command); window.whaleToast?.(command === 'desktop' ? '已切换为独立桌面模式' : '已切换为跟随 Antigravity'); } catch (e) { window.whaleToast?.(e.message); } finally {button.disabled=false;} };
      }
      container.append(modeRow);
    }
  }
  window.addEventListener('whale-open-insights', open);
})();
