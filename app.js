// ICIS 브리핑 앱: 잠금 해제 → data/ 의 암호화된 브리핑을 최근 날짜부터 찾아서 보여줌
import { DATA_DIR, recentKeys, normalize, relevanceLabel, groupFollowUps } from './data.js';
import { unlock, open } from './vault.js';

const PAGE_DAYS = 21;
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let privateKey = null;
let searched = 0;
let found = 0;

/* ── 기기 기억하기: 꺼낼 수 없는 키를 IndexedDB에 보관 ── */
const idb = (mode, fn) => new Promise((resolve) => {
  let req;
  try { req = indexedDB.open('icis-brief', 1); } catch { return resolve(null); }
  req.onupgradeneeded = () => req.result.createObjectStore('k');
  req.onerror = () => resolve(null);
  req.onsuccess = () => {
    try {
      const tx = req.result.transaction('k', mode);
      const r = fn(tx.objectStore('k'));
      tx.oncomplete = () => resolve(r?.result ?? null);
      tx.onerror = () => resolve(null);
    } catch { resolve(null); }
  };
});
const remembered = () => idb('readonly', (s) => s.get('pk'));
const remember = (k) => idb('readwrite', (s) => s.put(k, 'pk'));
const forget = () => idb('readwrite', (s) => s.delete('pk'));

/* ── 화면 조각 ── */
const star = (p) => (p ? '<span class="star" aria-label="파트너사">★</span>' : '');
const icis = (links) => links.map((u) => ` <a class="icis" href="${esc(u)}" target="_blank" rel="noopener noreferrer">ICIS</a>`).join('');

function dateLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일 (${WD[new Date(y, m - 1, d).getDay()]})`;
}

function table(cls, head, rows) {
  if (!rows.length) return '';
  return `<div class="scroll"><table class="${cls}"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${esc(head[i])}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function badges(n) {
  const lab = relevanceLabel(n.relevance);
  return `<div class="tags">
    ${lab ? `<span class="rel ${lab.level}">${esc(lab.text)}<span class="meter" aria-label="관련성 ${n.relevance}/5">${'<i></i>'.repeat(n.relevance)}${'<b></b>'.repeat(5 - n.relevance)}</span></span>` : ''}
    ${n.business ? `<span class="biz">${esc(n.business)}</span>` : ''}
    ${n.product ? `<span class="prod">${esc(n.product)}</span>` : ''}
  </div>`;
}

const whoDue = (x) => [x.who, x.due && `${x.due}까지`].filter(Boolean).map(esc).join(' · ');

function followBox(f) {
  if (!f) return '';
  return `<div class="follow">
    <div class="fh">내 수출 업무 접목${f.deal ? ` · <b>${esc(f.deal)}</b>` : ''}</div>
    ${f.how ? `<p>${esc(f.how)}</p>` : ''}
    ${f.next ? `<p class="next"><span>다음 행동</span>${esc(f.next)}${whoDue(f) ? ` <em>${whoDue(f)}</em>` : ''}</p>` : ''}
  </div>`;
}

function newsCard(n, big) {
  const lab = relevanceLabel(n.relevance);
  return `<li class="card ${lab ? lab.level : ''} ${big ? 'big' : ''}">
    ${badges(n)}
    <h4>${esc(n.headline)}${icis(n.links)}</h4>
    ${n.detail ? `<p>${esc(n.detail)}</p>` : ''}
    ${n.impact ? `<p class="impact"><span>영향</span>${esc(n.impact)}</p>` : ''}
    ${n.action ? `<p class="act"><span>S&C 액션</span>${esc(n.action)}</p>` : ''}
    ${followBox(n.followUp)}
  </li>`;
}

function followUps(b) {
  const groups = groupFollowUps(b);
  if (!groups.length) return '';
  return `<h3>수출 업무 팔로업 <small>진행 중인 업무별로 이번 뉴스가 주는 의미</small></h3>
    <ul class="deals">${groups.map((g) => `<li class="deal ${g.items.length ? 'has' : ''}">
      <div class="dh"><b>${esc(g.name)}</b>${g.status ? `<span>${esc(g.status)}</span>` : ''}<em>${g.items.length ? `관련 뉴스 ${g.items.length}건` : '관련 뉴스 없음 · 확인 완료'}</em></div>
      ${g.items.length ? `<ol>${g.items.map((n) => `<li>
        <div class="dn">${esc(n.headline)}</div>
        ${n.followUp.how ? `<p>${esc(n.followUp.how)}</p>` : ''}
        ${n.followUp.next ? `<p class="next"><span>다음 행동</span>${esc(n.followUp.next)}${whoDue(n.followUp) ? ` <em>${whoDue(n.followUp)}</em>` : ''}</p>` : ''}
      </li>`).join('')}</ol>` : ''}
    </li>`).join('')}</ul>`;
}

function actionsBlock(b, id) {
  if (!b.actions.length) return '';
  let done = {};
  try { done = JSON.parse(localStorage.getItem('done-' + id) || '{}'); } catch {}
  return `<h3>할 일 <small>체크는 이 기기에만 저장</small></h3>
    <ul class="todo">${b.actions.map((a, i) => `<li><label>
      <input type="checkbox" data-todo="${id}" data-i="${i}" ${done[i] ? 'checked' : ''}>
      <span><b>${esc(a.who)}</b> ${esc(a.what)}${a.isNew ? '<span class="new">신규</span>' : ''}
      ${a.due || a.deal ? `<em>${[a.due && `${a.due}까지`, a.deal].filter(Boolean).map(esc).join(' · ')}</em>` : ''}</span>
    </label></li>`).join('')}</ul>`;
}

function sectionsBlock(sections) {
  const groups = [];
  for (const sec of sections) {
    let g = groups.find((x) => x.name === sec.group);
    if (!g) groups.push(g = { name: sec.group, secs: [] });
    g.secs.push(sec);
  }
  return groups.map((g) => `<details class="grp" open><summary>${esc(g.name)} <small>${g.secs.reduce((a, s) => a + s.items.length, 0)}건</small></summary>
    ${g.secs.map((sec) => `${sec.title ? `<h5>${esc(sec.title)}</h5>` : ''}<ul class="items">${sec.items.map((it) =>
      `<li>${it.label ? `<b>${star(it.partner)}${esc(it.label)}</b>${it.text ? ': ' : ''}` : star(it.partner)}${esc(it.text)}${icis(it.links)}</li>`).join('')}</ul>`).join('')}
  </details>`).join('');
}

function makersBlock(makers) {
  if (!makers.length) return '';
  const regions = [...new Set(makers.map((m) => m.region))];
  return `<details class="grp" open><summary>제조사 현황 <small>${makers.length}곳 · ★ 파트너사</small></summary>
    ${regions.map((r) => `<h5>${esc(r)}</h5>${table('stack', ['회사', '내용', '출처'],
      makers.filter((m) => m.region === r).map((m) => [star(m.partner) + esc(m.company), esc(m.detail), icis(m.links).trim()]))}`).join('')}
  </details>`;
}

function coverageLine(c) {
  const parts = [];
  if (c.seen != null) parts.push(`ICIS 기사 ${c.seen}건 확인`);
  if (c.included != null) parts.push(`반영 ${c.included}건`);
  if (c.note) parts.push(c.note);
  return parts.length ? `<p class="cov">누락 점검 · ${esc(parts.join(' · '))}</p>` : '';
}

function render(b, isOpen) {
  const id = (b.kind === 'weekly' ? 'w' : 'd') + b.date.replaceAll('-', '');
  const must = b.news.filter((n) => n.relevance >= 4);
  const rest = b.news.filter((n) => n.relevance < 4);
  const el = document.createElement('details');
  el.className = 'brief';
  el.id = id;
  el.open = isOpen;
  el.innerHTML = `
    <summary>
      <div class="date">${b.kind === 'weekly' ? '<span class="wk">주간</span>' : ''}${esc(b.kind === 'weekly' && b.period ? b.period : dateLabel(b.date))}</div>
      <h2>${esc(b.title)}</h2>
      <ol class="sum">${b.summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${must.length ? `<div class="mustcount">꼭 알아야 할 뉴스 ${must.length}건${isOpen ? '' : ' · 눌러서 펼치기'}</div>` : ''}
    </summary>
    ${must.length ? `<h3 class="musth">꼭 알아야 할 뉴스 <small>S&C 관련성 높은 순</small></h3><ul class="cards">${must.map((n) => newsCard(n, true)).join('')}</ul>` : ''}
    ${followUps(b)}
    ${rest.length ? `<h3>그 밖의 뉴스 <small>${rest.length}건</small></h3><ul class="cards">${rest.map((n) => newsCard(n, false)).join('')}</ul>` : ''}
    ${actionsBlock(b, id)}
    ${b.prices.length ? '<h3>가격 지표</h3>' + table('', ['지표', '수치', '변동'], b.prices.map((p) => [esc(p.name), esc(p.value), esc(p.change)])) : ''}
    ${b.sections.length || b.makers.length ? '<h3>시장 기록 <small>빠짐없이 · 문장마다 ICIS 원문</small></h3>' : ''}
    ${sectionsBlock(b.sections)}
    ${makersBlock(b.makers)}
    ${coverageLine(b.coverage)}`;
  const wrap = document.createElement('article');
  wrap.append(el);
  return wrap;
}

/* ── 불러오기 ── */
async function load(name) {
  const res = await fetch(`${DATA_DIR}${name}.json`, { cache: 'no-cache' }).catch(() => null);
  if (!res || !res.ok) return null;
  try {
    return { name, data: normalize(await open(privateKey, await res.json()), name.slice(0, 8)) };
  } catch (e) {
    return { name, error: e.name === 'OperationError' ? '이 비밀번호로 열 수 없는 파일입니다' : e.message };
  }
}

async function more() {
  $('more').disabled = true;
  $('status').textContent = '브리핑을 찾는 중…';
  const names = recentKeys(new Date(), searched, PAGE_DAYS).flatMap((k) => [`${k}-weekly`, k]);
  searched += PAGE_DAYS;
  const results = (await Promise.all(names.map(load))).filter(Boolean);
  for (const r of results) {
    if (r.error) {
      const p = document.createElement('p');
      p.className = 'err';
      p.textContent = `${r.name}.json: ${r.error}`;
      $('list').append(p);
      continue;
    }
    $('list').append(render(r.data, found === 0));
    found++;
  }
  $('status').textContent = found ? `브리핑 ${found}건 · 최근 ${searched}일` : `최근 ${searched}일 동안 올라온 브리핑이 없습니다.`;
  $('more').hidden = false;
  $('more').disabled = false;
}

function start() {
  $('lock').hidden = true;
  $('app').hidden = false;
  $('list').replaceChildren();
  searched = found = 0;
  more();
}

/* ── 이벤트 ── */
$('more').addEventListener('click', more);
$('reload').addEventListener('click', start);
$('logout').addEventListener('click', async () => {
  privateKey = null;
  await forget();
  $('list').replaceChildren();
  $('app').hidden = true;
  $('lock').hidden = false;
  $('secret').focus();
});
$('list').addEventListener('change', (e) => {
  const t = e.target;
  if (!t.matches?.('input[data-todo]')) return;
  const key = 'done-' + t.dataset.todo;
  try {
    const done = JSON.parse(localStorage.getItem(key) || '{}');
    if (t.checked) done[t.dataset.i] = 1; else delete done[t.dataset.i];
    localStorage.setItem(key, JSON.stringify(done));
  } catch {}
});

let box = null;
$('open').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('err').textContent = '';
  $('submit').disabled = true;
  $('submit').textContent = '여는 중…';
  try {
    privateKey = await unlock($('secret').value, box);
    $('secret').value = '';
    if ($('remember').checked) await remember(privateKey);
    start();
  } catch {
    $('err').textContent = '비밀번호가 맞지 않습니다.';
  } finally {
    $('submit').disabled = false;
    $('submit').textContent = '브리핑 열기';
  }
});

(async () => {
  try { box = await (await fetch('key.json', { cache: 'no-cache' })).json(); } catch {}
  if (!box?.ct) { $('lock').hidden = false; $('open').hidden = true; $('notset').hidden = false; return; }
  privateKey = await remembered();
  if (privateKey) start();
  else { $('lock').hidden = false; $('secret').focus(); }
})();
