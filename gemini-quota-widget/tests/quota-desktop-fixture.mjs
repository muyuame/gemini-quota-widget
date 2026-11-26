import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { makeFixture as baseFixture } from './desktop-fixture.mjs';
import { assertHeadUnobstructed } from './head-hit-regression.mjs';
const pause = ms => new Promise(r => setTimeout(r, ms));
const quotaFixture = { delay: 0, usedPercent: 12, fail: false };
let lastQuota = null;
export async function makeFixture(dataDir) {
  const options = await baseFixture(dataDir);
  fs.writeFileSync(path.join(dataDir, 'display-mode.json'), JSON.stringify({ mode: 'subscription' }));
  fs.writeFileSync(path.join(dataDir, 'ui-state.json'), JSON.stringify({ 'dshw-account-view': 'subscription' }));
  options.quotaService = {
    peek() { return lastQuota; },
    async get() {
      const { delay, usedPercent, fail } = quotaFixture;
      if (delay) await pause(delay);
      if (fail) throw Error('simulated offline');
      return lastQuota = { available: true, source: 'fixture', observedAt: Date.now(), windows: [
      { id: 'gemini:5h', group: 'gemini', limitId: 'gemini_5h', label: 'Gemini 5 小时额度', usedPercent, remainingPercent: 100 - usedPercent, windowDurationMins: 300, resetsAt: Date.now() + 3600000 },
      { id: 'gemini:weekly', group: 'gemini', limitId: 'gemini_weekly', label: 'Gemini 每周额度', usedPercent: 3, remainingPercent: 97, windowDurationMins: 10080, resetsAt: Date.now() + 6 * 86400000 },
      { id: 'third-party:5h', group: 'third-party', limitId: 'third_party_5h', label: 'Claude 5 小时额度', usedPercent: 2, remainingPercent: 98, windowDurationMins: 300, resetsAt: Date.now() + 3600000 },
      { id: 'third-party:weekly', group: 'third-party', limitId: 'third_party_weekly', label: 'Claude 每周额度', usedPercent: 6, remainingPercent: 94, windowDurationMins: 10080, resetsAt: Date.now() + 5 * 86400000 },
    ], models: [
      { label: 'Gemini 4 Pro', modelId: 'MODEL_GEMINI_4', group: 'gemini', remainingPercent: 100 - usedPercent, usedPercent, resetsAt: Date.now() + 3600000 },
      { label: 'Claude Sonnet', modelId: 'MODEL_CLAUDE_SONNET', group: 'third-party', remainingPercent: 98, usedPercent: 2, resetsAt: Date.now() + 86400000 },
    ], plan: { name: 'Google AI Pro', promptCredits: { available: 500, monthly: 500 }, flowCredits: { available: 100, monthly: 100 } } }; }, close() {},
  };
  return options;
}
export async function verifyDesktop({ app, window, screen, setHost, setTestCursor, dispatcher, dataDir, errors, renderInfo }) {
  const output = process.env.WHALE_DESKTOP_VERIFY_DIR;
  fs.mkdirSync(output, { recursive: true });
  const ev = code => window.webContents.executeJavaScript(code);
  const checks = [];
  const wait = async (code, title, timeout = 8000) => {
    const at = Date.now();
    while (Date.now() - at < timeout) { if (await ev(code)) return; await pause(60); }
    throw Error('Timed out: ' + title);
  };
  const area = screen.getPrimaryDisplay().workArea;
  await setHost({ hostAlive: true, hostPid: 123456, window: '0', visible: true, attached: true,
    bounds: screen.dipToScreenRect(null, { x: area.x + 30, y: area.y + 30, width: 950, height: 700 }) });
  const ignore = window.setIgnoreMouseEvents.bind(window);
  window.setIgnoreMouseEvents = () => ignore(true, { forward: false });
  ignore(true, { forward: false });
  const click = async (x, y) => {
    window.focus(); setTestCursor({ x, y });
    window.webContents.sendInputEvent({ type: 'mouseMove', x, y }); await pause(80);
    window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, x, y }); await pause(100);
    const transform = await ev("document.querySelector('.dshwv-body').style.transform");
    window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x, y }); await pause(300);
    return transform;
  };
  const clickBubble = async () => {
    const p = await ev("(()=>{const r=document.querySelector('.quota-inside').getBoundingClientRect();return {x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*.5)}})()");
    await click(p.x,p.y);
  };
  try {
    await wait("document.querySelector('.dshwv-img')?.naturalWidth === 1254", 'user image'); checks.push('Gemini-chan PNG rendered with original alpha');
    await wait("document.querySelectorAll('.quota-value').length === 2", 'quota bubble');
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-value')].map(e=>e.textContent)"), ['88%', '97%']);
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-row span')].map(e=>e.textContent)"), ['5 小时额度', '每周额度']); checks.push('remaining Gemini 5h and weekly quota in bubble');
    assert.equal(await ev("WhaleAccountView.mode"), 'subscription'); checks.push('subscription selected on first launch');
    const initialScale = await ev("document.querySelector('.dshwv-range').value");
    const scaling = [];
    for (const scale of [.6, 1, 1.8, 2.5]) {
      await ev(`(()=>{const input=document.querySelector('.dshwv-range');input.value='${scale}';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await pause(450);
      const layout = await ev("(()=>{const r=document.querySelector('.dshwv-root').getBoundingClientRect(),b=document.querySelector('.whale-account-card').getBoundingClientRect(),p=document.querySelector('.dshwv-pop').getBoundingClientRect(),a=document.querySelector('.dshwv-img').getBoundingClientRect();return {root:r.toJSON(),bubble:b.toJSON(),original:p.toJSON(),image:a.toJSON(),heading:parseFloat(getComputedStyle(document.querySelector('.whale-account-header strong')).fontSize),label:parseFloat(getComputedStyle(document.querySelector('.quota-row span')).fontSize),number:parseFloat(getComputedStyle(document.querySelector('.quota-value')).fontSize)}})()");
      for (const key of ['left','top','width','height']) assert.ok(Math.abs(layout.bubble[key]-layout.original[key])<1, `scale ${scale} ${key}: ${JSON.stringify(layout)}`);
      assert.ok(Math.abs(layout.heading-layout.root.width*66/1026)<.1);
      assert.ok(Math.abs(layout.label-layout.root.width*52/1026)<.1);
      assert.ok(Math.abs(layout.number-layout.root.width*128/1026)<.1);
      await assertHeadUnobstructed(ev,click,'scale '+scale);
      scaling.push({scale,...layout});
      const viewport = {x:Math.max(0,Math.floor(layout.root.left-16)),y:Math.max(0,Math.floor(layout.root.top-16)),width:Math.ceil(layout.root.width+32),height:Math.ceil(layout.root.height+32)};
      fs.writeFileSync(path.join(output,`widget-scale-${scale}.png`),(await window.webContents.capturePage(viewport)).toPNG());
    }
    await ev(`(()=>{const input=document.querySelector('.dshwv-range');input.value='${initialScale}';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await pause(450);
    checks.push('bubble silhouette, origin, labels and numbers scale with the original pet stage at 0.6 / 1 / 1.8 / 2.5');
    const effect = await ev("(()=>{const s=getComputedStyle(document.querySelector('.quota-value')),svg=document.querySelector('.quota-thought');return {animation:s.animationName,background:s.backgroundImage,position:s.backgroundPosition,stroke:svg?.querySelector('path')?.getAttribute('stroke'),grad:!!svg?.querySelector('#gemini-bubble-stroke-quota')}})()");
    assert.ok(effect.animation.includes('quota-number-flow') && effect.animation.includes('quota-number-float'), effect.animation);
    assert.equal(effect.grad, true);
    assert.equal(effect.stroke, 'url(#gemini-bubble-stroke-quota)');
    assert.match(effect.background,/linear-gradient/);
    await pause(400);
    assert.notEqual(await ev("getComputedStyle(document.querySelector('.quota-value')).backgroundPosition"),effect.position);
    assert.ok(await ev("getComputedStyle(document.querySelectorAll('.quota-value')[1]).animationName.includes('quota-number-flow')"));
    checks.push('colorful Gemini aurora gradient border and floating colorful quota typography verified');
    const point = await ev("(()=>{const r=document.querySelector('.dshwv-img').getBoundingClientRect();return {x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*.62)}})()");
    const pressed = await click(point.x, point.y);
    assert.ok(pressed.includes('scale'), pressed); checks.push('original press squash');
    assert.equal(await ev("!!document.querySelector('.whale-account-card')"), true);
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-value')].map(e=>e.textContent)"), ['88%', '97%']);
    await clickBubble();
    assert.equal(await ev("WhaleAccountView.scene"), 'claude');
    assert.equal(await ev("document.querySelector('.whale-account-header strong')?.textContent"), 'Claude 额度');
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-value')].map(e=>e.textContent)"), ['98%', '94%']);
    assert.ok(await ev("getComputedStyle(document.querySelector('.quota-value')).animationName.includes('quota-number-flow')"));
    await pause(200);
    const claudeViewport = await ev("(()=>{const a=document.querySelector('.dshwv-img').getBoundingClientRect(),b=document.querySelector('.whale-account-card').getBoundingClientRect();return {x:Math.max(0,Math.floor(Math.min(a.left,b.left)-16)),y:Math.max(0,Math.floor(Math.min(a.top,b.top)-16)),width:Math.ceil(Math.max(a.right,b.right)-Math.min(a.left,b.left)+16),height:Math.ceil(Math.max(a.bottom,b.bottom)-Math.min(a.top,b.top)+16)}})()");
    fs.writeFileSync(path.join(output,'claude-bubble-preview.png'),(await window.webContents.capturePage(claudeViewport)).toPNG());
    await clickBubble();
    assert.ok((await ev("document.querySelector('.quota-random-content')?.textContent"))?.trim());
    await click(point.x, point.y);
    assert.equal(await ev("!!document.querySelector('.quota-random-content')"), true);
    await clickBubble();
    assert.equal(await ev("!!document.querySelector('.whale-account-card')"), false); checks.push('character keeps quota open; bubble cycles Gemini -> Claude -> phrase -> close');
    quotaFixture.delay = 1300; quotaFixture.usedPercent = 10;
    await ev("WhaleAccountView.toggleBubble(document)");
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-value')].map(e=>e.textContent)"), ['88%', '97%']);
    assert.equal(await ev("document.querySelector('.quota-update-status').textContent"), '更新中');
    checks.push('slow refresh immediately displays cached percentages and updating indicator');
    await wait("document.querySelector('.quota-value')?.textContent === '90%'", 'fresh quota replaces cache');
    assert.equal(await ev("document.querySelector('.quota-update-status').textContent"), '');
    checks.push('new snapshot replaces old values and removes updating indicator');
    quotaFixture.delay = 100; quotaFixture.fail = true;
    await ev("WhaleAccountView.refresh(true)");
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-value')].map(e=>e.textContent)"), ['90%', '97%']);
    assert.equal(await ev("document.querySelector('.quota-update-status').textContent"), '更新失败');
    checks.push('failed refresh preserves the last percentages');
    quotaFixture.delay = 0; quotaFixture.fail = false; quotaFixture.usedPercent = 12;
    await ev("WhaleAccountView.refresh(true)");
    // Hover the painted body, then click the real refresh control in its visible area.
    const bodyPoint=await ev("(()=>{const r=document.querySelector('.quota-inside').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
    setTestCursor(bodyPoint);window.webContents.sendInputEvent({type:'mouseMove',...bodyPoint});await pause(100);
    const refreshPoint=await ev("(()=>{const e=document.querySelector('.quota-actions button'),r=e.getBoundingClientRect(),p={x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};return {...p,isButton:document.elementFromPoint(p.x,p.y)===e,nativeHit:__whaleInputTest.hit(p)}})()");
    assert.equal(refreshPoint.isButton,true,'visible refresh button remains clickable');assert.equal(refreshPoint.nativeHit,true);
    quotaFixture.usedPercent=14;await click(refreshPoint.x,refreshPoint.y);
    await wait("document.querySelector('.quota-value')?.textContent==='86%'",'refresh control fetches the next snapshot');
    quotaFixture.usedPercent=12;await ev("WhaleAccountView.refresh(true)");
    checks.push('manual refresh button remains clickable inside the painted bubble');
    quotaFixture.delay = 1100;
    await ev("window.__randomRefresh=WhaleAccountView.refresh(true); true");
    await clickBubble();
    assert.equal(await ev("WhaleAccountView.scene"), 'claude');
    await clickBubble();
    const firstPhrase = await ev("document.querySelector('.quota-random-content').textContent");
    assert.ok(firstPhrase.trim());
    assert.ok(!/鲸|大肥鱼|DeepSleep|dsh|GPT|Codex/i.test(firstPhrase),firstPhrase);
    assert.equal(await ev("!!document.querySelector('.quota-random-content .dshwv-trow')"),true);
    await ev("window.__randomRefresh");
    assert.equal(await ev("document.querySelector('.quota-random-content').textContent"),firstPhrase);
    await assertHeadUnobstructed(ev,click,'random phrase');
    checks.push('head clicks through transparent bubble bounds without advancing or closing a phrase');
    const randomViewport = await ev("(()=>{const a=document.querySelector('.dshwv-img').getBoundingClientRect(),b=document.querySelector('.whale-account-card').getBoundingClientRect();return {x:Math.max(0,Math.floor(Math.min(a.left,b.left)-16)),y:Math.max(0,Math.floor(Math.min(a.top,b.top)-16)),width:Math.ceil(Math.max(a.right,b.right)-Math.min(a.left,b.left)+16),height:Math.ceil(Math.max(a.bottom,b.bottom)-Math.min(a.top,b.top)+16)}})()");
    window.webContents.invalidate();await pause(60);
    fs.writeFileSync(path.join(output,'random-bubble-preview.png'),(await window.webContents.capturePage(randomViewport)).toPNG());
    await click(point.x, point.y);
    assert.equal(await ev("document.querySelector('.quota-random-content').textContent"),firstPhrase);
    await clickBubble(); assert.equal(await ev("!!document.querySelector('.whale-account-card')"),false);
    checks.push('bubble opens Claude then random phrase, late quota refresh does not replace phrase, final click closes');
    quotaFixture.delay = 0;
    await click(point.x,point.y);
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-value')].map(e=>e.textContent)"), ['88%', '97%']);
    await clickBubble();
    assert.equal(await ev("WhaleAccountView.scene"), 'claude');
    await clickBubble();
    const secondPhrase = await ev("document.querySelector('.quota-random-content').textContent");
    assert.notEqual(secondPhrase,firstPhrase);
    await clickBubble();
    // Verify disabling the Claude bubble setting skips the Claude scene directly.
    assert.equal(await ev("(()=>{const el=[...document.querySelectorAll('.dshwv-menu-row')].find(r=>r.textContent.includes('点击气泡切换 Claude 额度'))?.querySelector('input[type=checkbox]'); if(!el||!el.checked)return false; el.checked=false; el.dispatchEvent(new Event('change',{bubbles:true})); return true;})()"), true);
    await pause(200);
    assert.equal(await ev("WhaleAccountView.claudeBubbleEnabled"), false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, '.dshw-size.json'), 'utf8')).claudeBubbleOn, false);
    await ev("WhaleAccountView.toggleBubble(document)");
    await wait("document.querySelector('.quota-value')?.textContent === '88%'",'normal quota before disabled claude test');
    await clickBubble();
    assert.ok((await ev("document.querySelector('.quota-random-content')?.textContent"))?.trim(), 'disabling toggle skips Claude and opens phrase directly');
    await clickBubble();
    assert.equal(await ev("(()=>{const el=[...document.querySelectorAll('.dshwv-menu-row')].find(r=>r.textContent.includes('点击气泡切换 Claude 额度'))?.querySelector('input[type=checkbox]'); if(!el)return false; el.checked=true; el.dispatchEvent(new Event('change',{bubbles:true})); return true;})()"), true);
    await pause(200);
    await ev("WhaleAccountView.toggleBubble(document)");
    await wait("document.querySelector('.quota-value')?.textContent === '88%'",'normal quota restored after random');
    checks.push('claude bubble toggle persists and skips/restores Claude view correctly');
    await pause(450);
    const nearby = await ev("(()=>{const a=document.querySelector('.dshwv-img').getBoundingClientRect(),b=document.querySelector('.whale-account-card').getBoundingClientRect(),r=document.querySelector('.dshwv-root').getBoundingClientRect();return {overlap:b.bottom-a.top,target:r.width*(700/1026-.4055)}})()");
    assert.ok(Math.abs(nearby.overlap-nearby.target)<1, JSON.stringify(nearby));
    checks.push('thought bubble sits beside the top of the character');
    await ev("WhaleDashboard.refresh(true)");
    assert.deepEqual(await ev("[...document.querySelectorAll('.whale-quota-box strong')].map(e=>e.textContent)"), ['剩余 88.0%', '剩余 97.0%', '剩余 98.0%', '剩余 94.0%']); checks.push('dashboard quota and reset detail');
    assert.deepEqual(await ev("[...document.querySelectorAll('.whale-quota-box strong')].map(e=>getComputedStyle(e).color)"), ['rgb(52, 75, 148)','rgb(52, 75, 148)','rgb(52, 75, 148)','rgb(52, 75, 148)']);
    window.focus(); setTestCursor(point);
    window.webContents.sendInputEvent({type:'mouseMove', ...point}); await pause(80);
    window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});
    for(let n=1;n<=15;n++) {
      const x=Math.round(point.x+(25-point.x)*n/15);setTestCursor({x,y:point.y});
      window.webContents.sendInputEvent({type:'mouseMove',x,y:point.y});await pause(16);
    }
    window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:25,y:point.y});
    await wait("document.querySelector('.dshwv-root').classList.contains('dshwv-left')", 'left snap');
    await wait("document.querySelector('.whale-account-card').classList.contains('quota-left')", 'mirrored bubble');
    const mirrored = await ev("(()=>{const r=document.querySelector('.dshwv-root').getBoundingClientRect(),b=document.querySelector('.whale-account-card').getBoundingClientRect(),i=document.querySelector('.quota-inside').getBoundingClientRect();return {root:r.toJSON(),bubble:b.toJSON(),inside:i.toJSON()}})()");
    assert.ok(Math.abs(mirrored.bubble.left-mirrored.root.left)<1);
    assert.ok(Math.abs(mirrored.bubble.width-mirrored.root.width)<1);
    assert.ok(Math.abs((mirrored.inside.left+mirrored.inside.width/2-mirrored.bubble.left)/mirrored.bubble.width-.5575)<.01);
    await pause(450); // Let the drag-release squash settle before sampling head pixels.
    await assertHeadUnobstructed(ev,click,'left mirror');
    checks.push('drag snaps left and mirrors character and thought bubble; mirrored head remains clickable');
    await ev("window.dispatchEvent(new Event('whale-reset-position'))");await pause(600);
    // Exercise the real backend tracker -> local route -> automatic UI poll.
    const settingsFile = path.join(dataDir, '.dshw-size.json');
    const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    fs.writeFileSync(settingsFile, JSON.stringify({ ...settings, turnCostOn: true, turnCostCloseMs: 300 }));
    await ev("WhaleAccountView.close()");
    const meta = { id: 'fixture:quota-round', outcome: 'completed', notify: true, ts: Date.now() };
    dispatcher.quotaTurns.begin(meta);
    quotaFixture.usedPercent = 16; quotaFixture.delay = 850;
    const complete = dispatcher.quotaTurns.end(meta);
    await ev("WhaleAccountView.pollQuotaTurns()");
    await wait("!!document.querySelector('.whale-account-card')", 'auto bubble');
    assert.equal(await ev("document.querySelector('.quota-update-status').textContent"), '更新中');
    await pause(350);
    assert.equal(await ev("!!document.querySelector('.whale-account-card')"), true);
    checks.push('completion automatically opens a bubble and waits for the fresh reading');
    await complete; await ev("WhaleAccountView.pollQuotaTurns()");
    assert.deepEqual(await ev("[...document.querySelectorAll('.quota-turn-value')].map(e=>e.textContent)"), ['4%','0%']);
    assert.ok(await ev("[...document.querySelectorAll('.quota-turn-value')].every(e=>getComputedStyle(e).backgroundImage.includes('linear-gradient'))"));
    assert.ok(await ev("[...document.querySelectorAll('.quota-turn-value')].every(e=>getComputedStyle(e).animationName.includes('quota-number-flow'))"));
    assert.equal(await ev("document.querySelector('.whale-account-header strong').textContent"), '本轮消耗（观测）');
    window.webContents.invalidate();
    await ev("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    await pause(60);
    const turnViewport = await ev("(()=>{const a=document.querySelector('.dshwv-img').getBoundingClientRect(),b=document.querySelector('.whale-account-card').getBoundingClientRect();return {x:Math.max(0,Math.floor(Math.min(a.left,b.left)-16)),y:Math.max(0,Math.floor(Math.min(a.top,b.top)-16)),width:Math.ceil(Math.max(a.right,b.right)-Math.min(a.left,b.left)+16),height:Math.ceil(Math.max(a.bottom,b.bottom)-Math.min(a.top,b.top)+16)}})()");
    fs.writeFileSync(path.join(output, 'quota-turn-preview.png'), (await window.webContents.capturePage(turnViewport)).toPNG());
    await wait("!document.querySelector('.whale-account-card')", 'auto close after the final reading');
    checks.push('measured percentage-point consumption replaces updating and automatically closes');
    await ev("WhaleAccountView.pollQuotaTurns()");
    assert.equal(await ev("!!document.querySelector('.whale-account-card')"), false);
    checks.push('the completed round never replays on subsequent polls');
    await ev("WhaleAccountView.showTurn({id:'fixture:clicked-turn',phase:'updating',completedAt:Date.now(),windows:[]},300)");
    await clickBubble();
    const turnPhrase = await ev("document.querySelector('.quota-random-content').textContent");
    await ev("WhaleAccountView.showTurn({id:'fixture:clicked-turn',phase:'complete',windows:[{percentagePoints:4,windowDurationMins:300}]},300)");
    await pause(400);
    assert.equal(await ev("document.querySelector('.quota-random-content').textContent"),turnPhrase);
    await clickBubble();
    assert.equal(await ev("!!document.querySelector('.whale-account-card')"),false);
    checks.push('consumption bubble switches to phrase, then closes on the next bubble click');
    await ev("WhaleAccountView.showTurn({id:'fixture:head-outline',phase:'complete',windows:[{percentagePoints:4,windowDurationMins:300},{percentagePoints:0,windowDurationMins:10080}]},0)");
    await pause(450); await assertHeadUnobstructed(ev,click,'consumption');
    await clickBubble(); await clickBubble();
    checks.push('consumption head clicks leave the current bubble unchanged');
    quotaFixture.usedPercent = 12; quotaFixture.delay = 0;
    fs.writeFileSync(settingsFile, JSON.stringify(settings));
    await ev("WhaleAccountView.toggleBubble(document)");
    await wait("document.querySelector('.quota-value')?.textContent === '88%'", 'normal quota restored');
    assert.ok(await ev("getComputedStyle(document.querySelector('.quota-value')).animationName.includes('quota-number-flow')"));
    assert.ok(await ev("getComputedStyle(document.querySelectorAll('.quota-value')[1]).backgroundImage.includes('linear-gradient')"));
    await pause(500);
    const viewport = await ev("(()=>{const a=document.querySelector('.dshwv-img').getBoundingClientRect(),b=document.querySelector('.whale-account-card').getBoundingClientRect();return {x:Math.floor(Math.min(a.left,b.left)-20),y:Math.floor(Math.min(a.top,b.top)-20),width:Math.ceil(Math.max(a.right,b.right)-Math.min(a.left,b.left)+40),height:Math.ceil(Math.max(a.bottom,b.bottom)-Math.min(a.top,b.top)+40)}})()");
    fs.writeFileSync(path.join(output, 'widget-preview.png'), (await window.webContents.capturePage(viewport)).toPNG());
    const snapshot = await ev("({body:document.body.innerText,card:document.querySelector('.whale-account-card').getBoundingClientRect().toJSON(),image:document.querySelector('.dshwv-img').getBoundingClientRect().toJSON()})");
    assert.equal(errors.length, 0, errors.join('\n'));
    fs.writeFileSync(path.join(output, 'quota-desktop.json'), JSON.stringify({ ok: true, checks, errors, snapshot, scaling, rendering: renderInfo() }, null, 2));
    app.quit();
  } catch (error) {
    fs.writeFileSync(path.join(output, 'quota-desktop.json'), JSON.stringify({ ok: false, checks, error: error.stack, errors }, null, 2));
    app.exit(1);
  }
}
