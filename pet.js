// 단단이 AI 비서 (바탕화면 업무일정표 전용)
// - 화면 구석에서 자고 있다가 아침 브리핑 · 일정 30분 전 · 퇴근 전 내일 일정 · 큰 알림 때 깨어나서 알려 줘요
// - 누르면 대화창: 오늘/내일 일정 · 메모 남기기 · "내일 3시 회의 추가" 같은 말로 일정 추가 · 그 밖의 질문은 AI에게
// - AI는 Cloudflare Worker(키 보관) → Google Gemini. 주소는 settings/ai.url (비서 설정에서 넣음)
// - 캐릭터: Microsoft Fluent Emoji Animated (MIT License, Copyright (c) Microsoft Corporation) → pet/*.webp
// - 이 PC에 저장: 동물 · 위치 · 켜고 끈 기능 (pet-v2), '오늘 알려 줬음' 표시
let H = null, root = null, bubT = 0, sleepT = 0, chat = [], busy = false, aiUrl = '', view = 'chat', pending = null;
const ls = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) { } } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x };
const DOW = '일월화수목금토';
const md = k => { const d = new Date(k + 'T00:00:00'); return (d.getMonth() + 1) + '/' + d.getDate() + '(' + DOW[d.getDay()] + ')' };

const KINDS = { dog: '강아지', cat: '고양이', rabbit: '토끼', bear: '곰', panda: '판다', hamster: '햄스터', fox: '여우', koala: '코알라', tiger: '호랑이', penguin: '펭귄' };
const DEF = { kind: 'dog', side: 'left', on: true, brief: true, evening: true, soon: true, share: false, desk: true };
const DESK_MIN = 10, DESK_AT = '16:30';   // 바탕화면 파일이 이만큼 쌓이면 이 시각 이후 정리 권하기
const app = n => { try { const f = window.top[n]; return typeof f === 'function' ? f : null } catch (e) { return null } };
const conf = () => { try { return { ...DEF, ...JSON.parse(ls.get('pet-v2') || '{}') } } catch (e) { return { ...DEF } } };
const save = c => ls.set('pet-v2', JSON.stringify(c));
const SOON = 30, EVENING = '17:30';
const img = (k, still) => H.base + 'pet/' + k + (still ? '-still.png' : '.webp');
const animal = () => KINDS[conf().kind] || '강아지';

const CSS = `
.dp{position:fixed;bottom:14px;z-index:60;display:flex;align-items:flex-end;gap:8px;pointer-events:none;font-family:inherit;color:#1f2933}
.dp.left{left:14px}.dp.right{right:14px;flex-direction:row-reverse}
.dp .dp-me{position:relative;width:96px;height:96px;pointer-events:auto;cursor:pointer;background:none;border:0;padding:0;flex:none}
.dp .dp-me img{width:96px;height:96px;display:block;filter:drop-shadow(0 4px 6px rgba(0,0,0,.15));transition:filter .4s}
.dp:not(.awake) .dp-me img.face{filter:saturate(.55) brightness(.97) drop-shadow(0 3px 4px rgba(0,0,0,.1));animation:dp-breath 3.6s ease-in-out infinite;transform-origin:50% 90%}
.dp .dp-me .zz{position:absolute;width:44px;height:44px;top:-22px;right:-14px;filter:none;opacity:.85}
.dp.right .dp-me .zz{right:auto;left:-14px}
.dp.awake .dp-me .zz{display:none}
.dp .dp-me:focus-visible{outline:3px solid #1c7ed6;outline-offset:4px;border-radius:24px}
.dp.alert .dp-me{animation:dp-hop .7s cubic-bezier(.3,1.6,.5,1) 3}
.dp .dp-bub,.dp .dp-pan{pointer-events:auto;background:#fff;border:2px solid #1f2933;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,.14);font-size:15px;line-height:1.55}
.dp .dp-bub{position:relative;max-width:320px;padding:10px 30px 10px 14px;margin-bottom:60px}
.dp .dp-bub[hidden],.dp .dp-pan[hidden]{display:none}
.dp .dp-bub b,.dp .dp-pan b{color:#1864ab}
.dp .dp-x{position:absolute;top:4px;right:8px;border:0;background:none;font-size:17px;cursor:pointer;color:#8a96a3;line-height:1}
.dp .dp-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.dp button.ch{font:inherit;font-size:13px;border:1px solid #cfd8e3;background:#f6f8fb;border-radius:999px;padding:4px 11px;cursor:pointer;color:#1f2933}
.dp button.ch:hover{background:#e9eef5}
.dp button.ch.pri{background:#1f2933;color:#fff;border-color:#1f2933}
.dp .dp-pan{width:360px;max-width:calc(100vw - 140px);height:min(520px,70vh);display:flex;flex-direction:column;overflow:hidden;margin-bottom:6px}
.dp .dp-hd{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e3e8ef;background:#f8fafc}
.dp .dp-hd h3{margin:0;font-size:15px;flex:1}
.dp .dp-hd small{color:#8a96a3;font-weight:400}
.dp .dp-hd button{border:0;background:none;font-size:17px;cursor:pointer;color:#5b6570;padding:2px 4px}
.dp .dp-log{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#fff}
.dp .m{max-width:86%;padding:8px 12px;border-radius:14px;white-space:pre-wrap;word-break:break-word}
.dp .m.a{align-self:flex-start;background:#f1f4f8;border-top-left-radius:4px}
.dp .m.u{align-self:flex-end;background:#1f2933;color:#fff;border-top-right-radius:4px}
.dp .m.wait{color:#8a96a3}
.dp .dp-chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px 0}
.dp form.dp-in{display:flex;gap:6px;padding:10px 12px 12px}
.dp form.dp-in input{flex:1;font:inherit;font-size:14px;border:1px solid #cfd8e3;border-radius:10px;padding:8px 10px;min-width:0}
.dp form.dp-in button{font:inherit;font-size:14px;border:0;background:#1f2933;color:#fff;border-radius:10px;padding:0 14px;cursor:pointer}
.dp .dp-set{flex:1;overflow:auto;padding:12px;font-size:14px}
.dp .dp-set h4{margin:12px 0 6px;font-size:13px;color:#5b6570}
.dp .dp-set h4:first-child{margin-top:0}
.dp .dp-kinds{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
.dp .dp-kinds button{border:2px solid transparent;background:#f6f8fb;border-radius:12px;padding:4px 0 2px;cursor:pointer;font:inherit;font-size:11px;color:#1f2933}
.dp .dp-kinds button img{width:40px;height:40px;display:block;margin:0 auto}
.dp .dp-kinds button.on{border-color:#1f2933;background:#fff}
.dp .dp-set label.t{display:flex;gap:8px;align-items:flex-start;margin:6px 0;cursor:pointer}
.dp .dp-set input[type=url]{width:100%;box-sizing:border-box;font:inherit;font-size:13px;border:1px solid #cfd8e3;border-radius:8px;padding:6px 8px}
.dp .dp-set .note{color:#5b6570;font-size:12px;line-height:1.5;margin:6px 0}
.dp .dp-set .note.warn{color:#9c4a00;background:#fff4e6;border-radius:8px;padding:6px 8px}
.dp .dp-mini{pointer-events:auto;border:0;background:#fff;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.18);width:34px;height:34px;cursor:pointer;font-size:18px}
@keyframes dp-breath{0%,100%{transform:scale(1)}50%{transform:scale(1.035,.97)}}
@keyframes dp-hop{0%,100%{transform:translateY(0)}40%{transform:translateY(-22px)}}
@media (max-width:700px){.dp{display:none}}
@media (prefers-reduced-motion:reduce){.dp *{animation:none!important}}`;

export function initPet(h) {
  H = h; if (root) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  root = document.createElement('div'); document.body.appendChild(root);
  draw();
  H.aiGet().then(s => { aiUrl = (s && s.url) || '' }).catch(() => { });
  setInterval(tick, 60000); startBrief();
  new MutationObserver(() => { const a = document.querySelector('.big-alert h2'); if (a && conf().on) alertHop(a.textContent.trim()) })
    .observe(document.body, { childList: true });
}

// ── 그리기 ──
function draw() {
  const c = conf();
  if (!c.on) {
    root.className = 'dp ' + c.side;
    root.innerHTML = '<button type="button" class="dp-mini" title="비서 다시 부르기" aria-label="비서 다시 부르기">🐾</button>';
    root.querySelector('.dp-mini').onclick = () => { save({ ...conf(), on: true }); draw(); wake(); say('다시 왔어요! 🐾') };
    return;
  }
  root.className = 'dp ' + c.side + (root.classList.contains('awake') ? ' awake' : '');
  root.innerHTML =
    '<button type="button" class="dp-me" aria-label="단단이 비서 (' + animal() + ') 열기"><img class="face" alt="" src="' + img(c.kind, true) + '"><img class="zz" alt="" src="' + H.base + 'pet/zzz.webp"></button>' +
    '<div class="dp-bub" role="status" aria-live="polite" hidden><button type="button" class="dp-x" aria-label="닫기">×</button><div class="dp-t"></div></div>' +
    '<div class="dp-pan" role="dialog" aria-label="단단이 비서" hidden></div>';
  root.querySelector('.dp-me').onclick = () => { const p = root.querySelector('.dp-pan'); p.hidden ? openPanel() : closePanel() };
  root.querySelector('.dp-bub .dp-x').onclick = () => hideBub();
  root.querySelector('.dp-bub').addEventListener('click', onAct);
  face();
}
function face() { const f = root && root.querySelector('img.face'); if (f) { const want = img(conf().kind, !root.classList.contains('awake')); if (f.getAttribute('src') !== want) f.setAttribute('src', want) } }
function wake() { if (!root) return; root.classList.add('awake'); face(); clearTimeout(sleepT) }
function sleepLater(ms) { clearTimeout(sleepT); sleepT = setTimeout(() => { if (!root.querySelector('.dp-pan') || root.querySelector('.dp-pan').hidden) { if (root.querySelector('.dp-bub') && !root.querySelector('.dp-bub').hidden) return; root.classList.remove('awake', 'alert'); face() } }, ms) }
function say(html, btns, stay) {
  if (!conf().on) return;
  const b = root.querySelector('.dp-bub'); if (!b) return;
  wake(); root.querySelector('.dp-t').innerHTML = html + (btns ? '<div class="dp-btns">' + btns + '</div>' : '');
  b.hidden = false; clearTimeout(bubT);
  if (!stay) bubT = setTimeout(hideBub, 15000);
}
function hideBub() { const b = root && root.querySelector('.dp-bub'); if (b) b.hidden = true; attn(false); sleepLater(4000) }
function attn(on) { try { const t = window.top; if (on && t.appAttention) t.appAttention(); else if (!on && t.appAttentionDone && !document.querySelector('.big-alert')) t.appAttentionDone() } catch (e) { } }
function alertHop(text) { wake(); root.classList.remove('alert'); void root.offsetWidth; root.classList.add('alert'); say('<b>알림!</b> ' + esc(text)); setTimeout(() => root.classList.remove('alert'), 2400) }

// ── 대화창 ──
function openPanel(first) {
  hideBubQuiet(); wake(); view = 'chat';
  const p = root.querySelector('.dp-pan'); p.hidden = false;
  if (!chat.length) addMsg('a', '안녕하세요' + (H.name() ? ', ' + H.name() + '님' : '') + '! 저는 단단이 비서 ' + animal() + '예요 🐾\n오늘 일정, 메모, 일정 추가를 도와드려요. 궁금한 건 편하게 물어보세요.');
  renderPanel(); if (first) send(first);
}
function hideBubQuiet() { const b = root.querySelector('.dp-bub'); if (b) b.hidden = true }
function closePanel() { const p = root.querySelector('.dp-pan'); if (p) p.hidden = true; sleepLater(3000) }
function renderPanel() {
  const p = root.querySelector('.dp-pan'); if (!p || p.hidden) return;
  if (view === 'set') return renderSet(p);
  p.innerHTML = '<div class="dp-hd"><h3>단단이 비서 <small>' + animal() + (aiUrl ? ' · AI 연결됨' : '') + '</small></h3><button type="button" data-a="set" title="설정" aria-label="설정">⚙</button><button type="button" data-a="close" title="닫기" aria-label="닫기">×</button></div>' +
    '<div class="dp-log" aria-live="polite">' + chat.map(m => '<div class="m ' + m.r + (m.wait ? ' wait' : '') + '">' + (m.html || esc(m.t)) + '</div>').join('') + '</div>' +
    '<div class="dp-chips"><button type="button" class="ch" data-a="today">오늘 일정</button><button type="button" class="ch" data-a="tom">내일 일정</button><button type="button" class="ch" data-a="memo">메모 남기기</button><button type="button" class="ch" data-a="add">일정 추가</button>' + (app('appDesktopSort') ? '<button type="button" class="ch" data-a="desk">바탕화면 정리</button>' : '') + '<button type="button" class="ch" data-a="help">무엇을 할 수 있어?</button></div>' +
    '<form class="dp-in" autocomplete="off"><input type="text" name="q" placeholder="예) 내일 오후 3시 장학 협의회 추가" aria-label="비서에게 말하기" maxlength="500"><button type="submit">보내기</button></form>';
  p.onclick = onAct;
  p.querySelector('form').onsubmit = e => { e.preventDefault(); const i = e.target.q, v = i.value.trim(); if (!v || busy) return; i.value = ''; send(v) };
  const log = p.querySelector('.dp-log'); log.scrollTop = log.scrollHeight;
  setTimeout(() => { const i = p.querySelector('input[name=q]'); if (i) i.focus() }, 30);
}
function addMsg(r, t, html) { chat.push({ r, t, html }); if (chat.length > 40) chat.splice(0, chat.length - 40); renderPanel() }
function fill(v) { const i = root.querySelector('.dp-pan input[name=q]'); if (i) { i.value = v; i.focus(); i.setSelectionRange(v.length, v.length) } }

function onAct(e) {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'close') return closePanel();
  if (a === 'set') { view = 'set'; return renderPanel() }
  if (a === 'back') { view = 'chat'; return renderPanel() }
  if (a === 'open') return openPanel();
  if (a === 'today') return openOr(() => reply(brief(0)));
  if (a === 'tom') return openOr(() => reply(brief(1)));
  if (a === 'memo') return openOr(() => fill('메모: '));
  if (a === 'add') return openOr(() => fill('내일 오후 3시 회의 추가'));
  if (a === 'help') return openOr(() => reply(HELP));
  if (a === 'desk') { hideBubQuiet(); return deskSort(!root.querySelector('.dp-pan').hidden) }
  if (a === 'ok-add' && pending) return doAdd(b.dataset.w);
  if (a === 'later') return hideBub();
  if (a === 'no-add') { pending = null; return reply('알겠어요, 추가하지 않을게요.') }
  if (a === 'kind') { save({ ...conf(), kind: b.dataset.k }); face(); return renderPanel() }
  if (a === 'side') { save({ ...conf(), side: b.dataset.s }); const open = !root.querySelector('.dp-pan').hidden; draw(); if (open) { wake(); view = 'set'; root.querySelector('.dp-pan').hidden = false; renderPanel() } return }
  if (a === 'hide') { save({ ...conf(), on: false }); return draw() }
  if (a === 'ai-save') return aiSave();
  if (a === 'ai-test') return aiTest();
}
function openOr(fn) { const p = root.querySelector('.dp-pan'); if (p.hidden) openPanel(); fn() }
function reply(html) { addMsg('a', '', html) }

const HELP = '이렇게 말해 보세요 🐾<br>• <b>오늘 일정</b> / <b>내일 일정</b> — 일정 정리<br>• <b>메모: 공문 회신 확인</b> — 메모장에 저장<br>• <b>내일 오후 3시 협의회 추가</b> — 일정 추가 (개인 · 팀 고르기)<br>• <b>12월 18일 종일 출장 등록</b> — 종일 일정<br>• <b>오늘 날씨</b> / <b>내일 비 와?</b> — 창원 날씨<br>• <b>바탕화면 정리해줘</b> — 바탕화면 파일을 업무 폴더로 정리<br>• 그 밖의 질문 — AI가 답해요' ;

// ── 말 알아듣기 ──
async function send(text) {
  addMsg('u', text);
  const t = text.replace(/\s+/g, ' ').trim();
  let m;
  if ((m = t.match(/^(?:메모|기억)\s*[:：]?\s*(.+)$/)) || (m = t.match(/^(.+?)\s*(?:라고\s*)?(?:메모|기억)\s*(?:해\s*줘|해줘|해\s*주세요|해주세요|해|하기)\s*[.!]?$/))) return memo(m[1]);
  if (/^(?:도움말?|사용법|뭐\s*할\s*수|무엇을 할 수)/.test(t)) return reply(HELP);
  if (/(날씨|기온|우산|비\s*(와|오|올)|눈\s*(와|오|올)|추워|더워|미세\s*먼지)/.test(t) && !/(추가|등록|넣어|잡아)/.test(t)) return weather(/(내일|명일)/.test(t) ? 1 : 0);
  if ((/바탕\s*화면/.test(t) && /(정리|치워|청소|옮겨)/.test(t)) || /^(?:파일\s*)?정리\s*(?:해\s*줘|해줘|해\s*주세요|좀)?\s*[.!]?$/.test(t)) return deskSort(true);
  const addish = /(추가|등록|넣어|잡아|기록해|일정\s*만들)/.test(t);
  const sched = /(일정|할\s*일|브리핑|스케줄|뭐\s*(해|하|있))/;
  if (!addish && /(오늘|금일)/.test(t) && sched.test(t)) return reply(brief(0));
  if (!addish && /내일/.test(t) && sched.test(t)) return reply(brief(1));
  if (/^(할\s*일|브리핑|일정)\??$/.test(t)) return reply(brief(0));
  const s = parseWhen(t);
  if (addish || (s.date && s.time)) {
    if (!s.date) return reply('언제인지 알려 주세요. 예) <b>내일 오후 3시 ' + esc(s.title || '회의') + ' 추가</b>');
    if (!s.title) return reply('어떤 일정인지 제목도 같이 알려 주세요. 예) <b>' + md(s.date) + ' ' + (s.time || '') + ' 협의회 추가</b>');
    pending = s;
    return reply('이렇게 추가할까요?<br><b>' + md(s.date) + ' ' + (s.time || '종일') + '</b> · ' + esc(s.title) +
      '<div class="dp-btns"><button type="button" class="ch pri" data-a="ok-add" data-w="P">개인 일정에 추가</button><button type="button" class="ch" data-a="ok-add" data-w="team">팀 일정에 추가</button><button type="button" class="ch" data-a="no-add">취소</button></div>');
  }
  return ask(t);
}
async function memo(body) {
  body = body.trim(); if (!body) return reply('무엇을 메모할까요? 예) <b>메모: 공문 회신 확인</b>');
  try { await H.addMemo(body); reply('메모장에 저장했어요 📝<br>「' + esc(body.length > 60 ? body.slice(0, 60) + '…' : body) + '」<br><small>업무일정표 ☰ → 메모장에서 볼 수 있어요.</small>') }
  catch (e) { reply('메모를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.') }
}
async function doAdd(w) {
  const s = pending; pending = null;
  try { const where = await H.addTask({ title: s.title, date: s.date, time: s.time || '' }, w); reply((where === 'P' ? '개인' : '팀') + ' 일정에 추가했어요 ✅<br><b>' + md(s.date) + ' ' + (s.time || '종일') + '</b> · ' + esc(s.title)) }
  catch (e) { reply('일정을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.') }
}

// ── 날씨 (창원 · Open-Meteo 무료 · 키 없음, AI를 거치지 않아 빠름) ──
const WMO = { 0: '맑음 ☀️', 1: '대체로 맑음 🌤️', 2: '구름 조금 ⛅', 3: '흐림 ☁️', 45: '안개 🌫️', 48: '안개 🌫️', 51: '이슬비 🌦️', 53: '이슬비 🌦️', 55: '이슬비 🌦️', 61: '비 🌧️', 63: '비 🌧️', 65: '강한 비 🌧️', 66: '어는 비 🌧️', 67: '어는 비 🌧️', 71: '눈 🌨️', 73: '눈 🌨️', 75: '많은 눈 ❄️', 77: '싸락눈 🌨️', 80: '소나기 🌦️', 81: '소나기 🌦️', 82: '강한 소나기 ⛈️', 85: '눈 소나기 🌨️', 86: '눈 소나기 🌨️', 95: '뇌우 ⛈️', 96: '뇌우 ⛈️', 99: '뇌우 ⛈️' };
async function weather(n) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=35.2279&longitude=128.6811&current=temperature_2m,apparent_temperature,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=2', { signal: ac.signal });
    const d = await r.json(), dy = d.daily, c = d.current, k = dy.time[n];
    const rain = dy.precipitation_probability_max[n], tip = rain >= 60 ? '<br>☂️ 우산 챙기세요!' : rain >= 30 ? '<br>혹시 모르니 작은 우산이 있으면 좋아요.' : '';
    reply('<b>' + (n ? '내일' : '오늘') + '(' + md(k) + ') 창원 날씨</b><br>' + (WMO[dy.weather_code[n]] || '') +
      (n ? '' : ' · 지금 ' + Math.round(c.temperature_2m) + '°C (체감 ' + Math.round(c.apparent_temperature) + '°C)') +
      '<br>최저 ' + Math.round(dy.temperature_2m_min[n]) + '°C / 최고 ' + Math.round(dy.temperature_2m_max[n]) + '°C · 비 올 확률 ' + rain + '%' + tip + '<br><small>자료: Open-Meteo</small>');
  } catch (e) { reply('날씨를 가져오지 못했어요. 잠시 뒤 다시 물어봐 주세요.') }
  clearTimeout(to);
}

// ── 바탕화면 정리 (바탕화면 업무일정표 프로그램이 PowerShell 정리 프로그램을 띄움) ──
async function deskSort(inChat) {
  const f = app('appDesktopSort'), say2 = h => inChat ? reply(h) : say(h);
  if (!f) return say2('바탕화면 정리는 <b>새 업무일정표 프로그램</b>에서 할 수 있어요. 단단이 첫 화면에서 업무일정표.zip을 다시 받아 바꿔 주세요.');
  try {
    const r = await f();
    if (r && String(r).startsWith('!')) return say2('바탕화면 정리 프로그램을 열지 못했어요 😢<br><small>' + esc(String(r).slice(1)) + '</small>');
    say2('바탕화면 정리 창을 열었어요 🧹<br>추천 위치를 한 번 훑어보고 <b>[체크한 파일 이동]</b>을 눌러 주세요.<br><small>처음이면 업무 파일을 모아 두는 폴더를 먼저 골라요. 창이 안 보이면 작업 표시줄을 확인해 주세요.</small>');
  } catch (e) { say2('바탕화면 정리 프로그램을 열지 못했어요 😢') }
}
async function deskCheck(k) {
  const f = app('appDesktopCount'); if (!f) return;
  ls.set('pet-desk', k);
  let n = -1; try { n = +(await f()) } catch (e) { }
  if (n >= DESK_MIN) say('바탕화면에 파일이 <b>' + n + '개</b> 쌓였어요 📂<br>퇴근 전에 업무 폴더로 정리할까요?', '<button type="button" class="ch pri" data-a="desk">정리하기</button><button type="button" class="ch" data-a="later">나중에</button>', true);
}

// "내일 오후 3시 반 장학 협의회 추가" → { date:'2026-12-11', time:'15:30', title:'장학 협의회' }
function parseWhen(text) {
  let t = ' ' + text + ' ', date = '', time = '';
  const now = new Date(), base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cut = re => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m };
  let m;
  if ((m = cut(/(\d{4})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})일?/))) date = ymd(new Date(+m[1], +m[2] - 1, +m[3]));
  else if ((m = cut(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/)) || (m = cut(/(?<![\d:])(\d{1,2})[./](\d{1,2})(?![\d:])/))) {
    let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]); if (d < addD(base, -30)) d = new Date(now.getFullYear() + 1, +m[1] - 1, +m[2]); date = ymd(d);
  } else if ((m = cut(/(오늘|금일|내일|명일|모레|글피)/))) date = ymd(addD(base, { 오늘: 0, 금일: 0, 내일: 1, 명일: 1, 모레: 2, 글피: 3 }[m[1]]));
  else if ((m = cut(/(다음\s*주|담주|이번\s*주|금주)?\s*([월화수목금토일])요일/))) {
    const want = DOW.indexOf(m[2]), cur = base.getDay(); let diff = (want - cur + 7) % 7;
    if (m[1] && /다음|담/.test(m[1])) diff = (want === 0 ? 7 : want) - (cur === 0 ? 7 : cur) + 7;
    else if (m[1]) diff = (want === 0 ? 7 : want) - (cur === 0 ? 7 : cur);
    date = ymd(addD(base, diff));
  } else if ((m = cut(/(?<![\d])(\d{1,2})\s*일(?![간정])/))) {
    let d = new Date(now.getFullYear(), now.getMonth(), +m[1]); if (d < base) d = new Date(now.getFullYear(), now.getMonth() + 1, +m[1]); date = ymd(d);
  }
  if ((m = cut(/(?<![\d])(\d{1,2}):(\d{2})/))) time = pad(+m[1]) + ':' + m[2];
  else if ((m = cut(/(오전|오후|아침|낮|저녁|밤|새벽)?\s*(\d{1,2})\s*시(?!간)\s*(반|(\d{1,2})\s*분)?/))) {
    let h = +m[2]; const mm = m[3] === '반' ? 30 : m[4] ? +m[4] : 0, ap = m[1] || '';
    if (/오후|저녁|밤|낮/.test(ap) && h < 12) h += 12; else if (!ap && h >= 1 && h <= 7) h += 12;
    if (h < 24) time = pad(h) + ':' + pad(Math.min(mm, 59));
  }
  cut(/종일|하루\s*종일/);
  let title = t.replace(/(일정\s*)?(을|를)?\s*(추가|등록|기록)\s*(해\s*줘|해줘|해\s*주세요|해주세요|해|하기|부탁해?)?\s*[.!?]?/g, ' ')
    .replace(/(넣어|잡아)\s*(줘|주세요|줄래)?\s*[.!?]?/g, ' ').replace(/\s(에|에는|부터)\s/g, ' ').replace(/^\s*(에|에는)\s+/, ' ')
    .replace(/\s+/g, ' ').trim().replace(/^(에|에는|부터)\s+/, '').replace(/\s*(일정|에)$/, '').trim();
  return { date, time, title };
}

// ── 일정 정리 ──
function items(n) { try { return H.day(n) || [] } catch (e) { return [] } }
function line(t, k) {
  const multi = t.endDate && t.endDate !== t.date;
  const when = t.time ? '<b>' + t.time + '</b>' : multi ? '<b>' + md(t.date) + '~' + md(t.endDate) + '</b>' : '<b>종일</b>';
  return '• ' + when + ' ' + esc(t.title) + (t.owner === 'P' ? ' <small>(개인)</small>' : '');
}
function brief(n) {
  const list = items(n), k = ymd(addD(new Date(), n)), who = H.name() ? H.name() + '님' : '';
  if (!list.length) return (n ? '내일(' + md(k) + ')은' : '오늘(' + md(k) + ')은') + ' 등록된 일정이 없어요 🍀' + (n ? '' : '<br><small>내일 일정 ' + items(1).length + '개</small>');
  const head = n ? '내일(' + md(k) + ') 일정 ' + list.length + '개예요.' : (new Date().getHours() < 12 ? '좋은 아침이에요' + (who ? ', ' + esc(who) : '') + '! ' : '') + '오늘(' + md(k) + ') 일정 ' + list.length + '개예요.';
  const shown = list.slice(0, 8).map(t => line(t, k)).join('<br>');
  return head + '<br>' + shown + (list.length > 8 ? '<br><small>외 ' + (list.length - 8) + '개</small>' : '') + (n ? '' : '<br><small>내일 일정 ' + items(1).length + '개</small>');
}

// ── 컴퓨터를 켜면(업무일정표가 시작되면) 오늘 일정 브리핑: 일정이 불러와지면 바로, 3시간 안에 이미 했으면 생략 ──
function startBrief() {
  const t0 = Date.now(), poll = () => {
    if (!H.ready()) { if (Date.now() - t0 < 90000) setTimeout(poll, 1500); else tick(); return }
    const c = conf(), h = new Date().getHours();
    if (c.on && c.brief && h >= 6 && h < 21 && Date.now() - (+ls.get('pet-brief-at') || 0) > 3 * 3600e3) {
      ls.set('pet-brief', ymd(new Date())); ls.set('pet-brief-at', String(Date.now()));
      say(brief(0), '<button type="button" class="ch" data-a="open">비서와 이야기하기</button>', true);
    }
    setTimeout(tick, 5000);
  };
  setTimeout(poll, 1500);
}

// ── 시간마다 살펴보기: 아침 브리핑 · 30분 전 · 퇴근 전 내일 일정 ──
function tick() {
  if (!root || !conf().on || !H.ready()) return;
  const c = conf(), now = new Date(), k = ymd(now), hm = pad(now.getHours()) + ':' + pad(now.getMinutes());
  if (c.soon) {
    const soon = (H.next() || []).map(t => { const [h, m] = t.time.split(':').map(Number); return { ...t, at: new Date(t.date + 'T00:00:00').setHours(h, m, 0, 0) } })
      .filter(t => t.at - now > 0 && t.at - now <= SOON * 6e4 && ls.get('pet-soon-' + t.owner + '-' + t.id + '-' + t.date + '-' + t.time) !== '1').sort((a, b) => a.at - b.at);
    if (soon.length) {
      soon.forEach(t => ls.set('pet-soon-' + t.owner + '-' + t.id + '-' + t.date + '-' + t.time, '1'));
      const t = soon[0], mins = Math.round((t.at - now) / 6e4);
      say('<b>' + mins + '분 뒤</b> 「' + esc(t.title) + '」 일정이 있어요! (' + t.time + ')' + (soon.length > 1 ? '<br><small>그 밖에 ' + (soon.length - 1) + '개 더</small>' : ''), '<button type="button" class="ch" data-a="today">오늘 일정 보기</button>', true);
      attn(true); return;
    }
  }
  if (c.brief && now.getHours() >= 7 && hm < '12:00' && ls.get('pet-brief') !== k) { ls.set('pet-brief', k); ls.set('pet-brief-at', String(Date.now())); say(brief(0), '<button type="button" class="ch" data-a="open">비서와 이야기하기</button>', true); return }
  if (c.desk && hm >= DESK_AT && hm < '19:00' && ls.get('pet-desk') !== k && app('appDesktopCount')) { deskCheck(k); return }
  if (c.evening && hm >= EVENING && hm < '20:00' && ls.get('pet-eve') !== k) { ls.set('pet-eve', k); const n = items(1).length; if (n) say('오늘도 수고하셨어요! 🌙<br>' + brief(1), '', true) }
}

// ── AI ──
async function ask(t) {
  if (!aiUrl) return reply('그 말은 아직 잘 모르겠어요 🥲<br>AI가 연결되면 더 많은 걸 답할 수 있어요. ⚙ 설정에서 <b>AI 주소</b>를 넣어 주세요.<br><small>' + HELP.split('<br>').slice(1, 4).join('<br>') + '</small>');
  busy = true; chat.push({ r: 'a', t: '생각 중… 🐾', wait: true }); renderPanel();
  const hist = chat.filter(m => !m.wait && (m.r === 'u' || m.t)).slice(-8).map(m => ({ role: m.r === 'u' ? 'user' : 'assistant', text: m.t || '' })).filter(m => m.text);
  const ctx = conf().share ? items(0).map(x => (x.time || '종일') + ' ' + x.title).join('\n') : '';
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 45000);
  let out = '';
  try {
    const r = await fetch(aiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: hist, context: ctx, animal: animal() }), signal: ac.signal });
    const d = await r.json().catch(() => ({}));
    out = r.ok ? (d.text || '') : '⚠ ' + (d.error || ('AI 연결 오류 ' + r.status));
  } catch (e) { out = '⚠ AI에 연결하지 못했어요' + (e.name === 'AbortError' ? ' (시간 초과)' : '') + '. 잠시 뒤 다시 물어봐 주세요.' }
  clearTimeout(to); busy = false;
  chat = chat.filter(m => !m.wait); addMsg('a', out || '음… 잘 모르겠어요.');
}
function renderSet(p) {
  const c = conf();
  p.innerHTML = '<div class="dp-hd"><button type="button" data-a="back" aria-label="뒤로">←</button><h3>비서 설정</h3><button type="button" data-a="close" aria-label="닫기">×</button></div>' +
    '<div class="dp-set"><h4>비서 고르기</h4><div class="dp-kinds">' + Object.entries(KINDS).map(([k, n]) => '<button type="button" data-a="kind" data-k="' + k + '" class="' + (c.kind === k ? 'on' : '') + '" aria-pressed="' + (c.kind === k) + '"><img alt="" src="' + img(k, true) + '">' + n + '</button>').join('') + '</div>' +
    '<h4>자리</h4><div class="dp-btns" style="margin:0"><button type="button" class="ch' + (c.side === 'left' ? ' pri' : '') + '" data-a="side" data-s="left">왼쪽 아래</button><button type="button" class="ch' + (c.side === 'right' ? ' pri' : '') + '" data-a="side" data-s="right">오른쪽 아래</button><button type="button" class="ch" data-a="hide">잠깐 숨기기</button></div>' +
    '<h4>알려 주기</h4>' +
    tg('brief', '컴퓨터를 켜면(업무일정표가 시작되면) 오늘 일정 브리핑 · 아침 7시 이후 처음 한 번') + tg('soon', '일정 30분 전에 깨어나서 알려 주기') + tg('evening', '퇴근 전(17:30) 내일 일정 미리 알려 주기') + (app('appDesktopCount') ? tg('desk', '오후 4시 반 이후 바탕화면 파일이 ' + DESK_MIN + '개 넘으면 정리 권하기') : '') +
    '<h4>AI 대화</h4><input type="url" id="dp-url" placeholder="https://….workers.dev" value="' + esc(aiUrl) + '" aria-label="AI 주소">' +
    '<div class="dp-btns"><button type="button" class="ch pri" data-a="ai-save">저장</button><button type="button" class="ch" data-a="ai-test">연결 확인</button><span class="note" id="dp-ai-st" style="margin:4px 0"></span></div>' +
    tg('share', 'AI에게 내 오늘 일정(제목 · 시간)도 알려 주기') +
    '<p class="note warn">AI는 Google Gemini 무료 버전이라, 적은 내용이 구글 서비스 개선에 쓰이거나 사람이 볼 수 있어요. 이름 · 연락처 · 학생 정보 같은 개인정보는 적지 마세요. 일정 정리 · 메모 · 일정 추가는 AI 없이 이 PC에서 처리돼요.</p>' +
    '<p class="note">캐릭터: Microsoft Fluent Emoji (MIT License)</p></div>';
  p.onclick = onAct;
  p.querySelectorAll('input[data-t]').forEach(i => i.onchange = () => save({ ...conf(), [i.dataset.t]: i.checked }));
}
const tg = (k, label) => '<label class="t"><input type="checkbox" data-t="' + k + '"' + (conf()[k] ? ' checked' : '') + '><span>' + label + '</span></label>';
async function aiSave() {
  const v = (root.querySelector('#dp-url').value || '').trim(), st = root.querySelector('#dp-ai-st');
  if (v && !/^https:\/\/[^\s]+$/.test(v)) { st.textContent = 'https:// 로 시작하는 주소를 넣어 주세요'; return }
  try { await H.aiSet(v); aiUrl = v; st.textContent = v ? '저장했어요 (팀 전체에 적용)' : 'AI 연결을 껐어요' } catch (e) { st.textContent = '저장하지 못했어요' }
}
async function aiTest() {
  const st = root.querySelector('#dp-ai-st'), v = (root.querySelector('#dp-url').value || '').trim() || aiUrl; if (!v) { st.textContent = '주소를 먼저 넣어 주세요'; return }
  st.textContent = '확인 중…';
  try { const r = await fetch(v), d = await r.json(); st.textContent = d.ok ? (d.key ? '연결됨 ✅ (' + (d.model || '') + ')' : '서버는 됐지만 GEMINI_API_KEY 비밀값이 없어요') : '응답이 이상해요' }
  catch (e) { st.textContent = '연결하지 못했어요 — 주소를 확인해 주세요' }
}
