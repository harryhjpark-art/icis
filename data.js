// ICIS 브리핑 데이터 형식 정리 (브라우저와 테스트, 암호화 스크립트가 같이 씀)
// 형식 설명: README.md 의 "데이터 형식"

export const DATA_DIR = 'data/';

// Date → 'YYYYMMDD' (기기 현지 날짜)
export function fileKey(d) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

// 오늘부터 거꾸로 start일 뒤 ~ start+count일 뒤까지의 날짜 키
export function recentKeys(today, start, count) {
  const keys = [];
  for (let i = start; i < start + count; i++) {
    keys.push(fileKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)));
  }
  return keys;
}

// 파일 이름: 데일리 YYYYMMDD, 주간 YYYYMMDD-weekly
export const fileName = (b) => b.date.replaceAll('-', '') + (b.kind === 'weekly' ? '-weekly' : '');

const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const httpsUrl = (v) => (typeof v === 'string' && /^https:\/\//.test(v.trim()) ? v.trim() : '');
const urls = (v) => arr(typeof v === 'string' ? [v] : v).map((u) => httpsUrl(typeof u === 'string' ? u : u?.url)).filter(Boolean);
const relevanceOf = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : 0; };
const count = (v) => (Number.isFinite(Number(v)) && str(v) ? Math.max(0, Math.round(Number(v))) : null);

// 관련성 → 표시 이름
export function relevanceLabel(r) {
  if (r >= 4) return { level: 'hi', text: '꼭 알아야 함' };
  if (r === 3) return { level: 'mid', text: '알아두면 좋음' };
  if (r >= 1) return { level: 'lo', text: '참고' };
  return null;
}

function followUpOf(f) {
  if (!f || typeof f !== 'object') return null;
  const x = { deal: str(f.deal), how: str(f.how), next: str(f.next), who: str(f.who), due: str(f.due) };
  return x.how || x.next ? x : null;
}

// 받은 JSON을 화면에 쓸 모양으로 정리. 꼭 필요한 값이 없으면 throw.
// key: 파일 이름의 YYYYMMDD (date와 맞는지 확인)
export function normalize(raw, key = '') {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('JSON 객체가 아닙니다');

  const date = str(raw.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push('date는 "YYYY-MM-DD" 형식이어야 합니다');
  else if (key && date.replaceAll('-', '') !== key) errors.push(`date(${date})가 파일 이름(${key})과 다릅니다`);

  const summary = arr(raw.summary).map(str).filter(Boolean);
  if (!summary.length) errors.push('summary(핵심 요약)가 비어 있습니다');

  // 뉴스: 관련성 높은 순, 같으면 rank 순
  const news = arr(raw.news).map((n, i) => ({
    rank: count(n?.rank) ?? i + 1,
    relevance: relevanceOf(n?.relevance),
    business: str(n?.business),
    product: str(n?.product),
    headline: str(n?.headline),
    detail: str(n?.detail),
    impact: str(n?.impact),
    action: str(n?.action),
    links: urls(n?.links),
    followUp: followUpOf(n?.followUp),
  })).filter((n) => n.headline)
    .sort((a, b) => b.relevance - a.relevance || a.rank - b.rank);

  // 진행 중인 수출 업무 목록 (뉴스가 없어도 '확인 완료'로 보여주기 위함)
  const deals = arr(raw.deals).map((d) => ({ name: str(d?.name), status: str(d?.status) })).filter((d) => d.name);

  const actions = arr(raw.actions).map((a) => ({
    who: str(a?.who), what: str(a?.what), due: str(a?.due), isNew: a?.isNew === true, deal: str(a?.deal),
  })).filter((a) => a.what);

  const prices = arr(raw.prices).map((p) => ({ name: str(p?.name), value: str(p?.value), change: str(p?.change) }))
    .filter((p) => p.name && p.value);

  const sections = arr(raw.sections).map((sec) => ({
    group: str(sec?.group) || '시장 기록',
    title: str(sec?.title),
    items: arr(sec?.items).map((it) => ({
      label: str(it?.label), text: str(it?.text), partner: it?.partner === true, links: urls(it?.links),
    })).filter((it) => it.text || it.label),
  })).filter((sec) => sec.items.length);

  const makers = arr(raw.makers).map((m) => ({
    region: str(m?.region) || '기타', company: str(m?.company), detail: str(m?.detail),
    partner: m?.partner === true, links: urls(m?.links),
  })).filter((m) => m.company && m.detail);

  const cov = raw.coverage && typeof raw.coverage === 'object' ? raw.coverage : {};
  const coverage = { seen: count(cov.seen), included: count(cov.included), note: str(cov.note) };

  if (errors.length) throw new Error(errors.join(' / '));
  return {
    version: Number(raw.version) || 1,
    kind: raw.kind === 'weekly' ? 'weekly' : 'daily',
    period: str(raw.period),
    date,
    title: str(raw.title) || summary[0],
    summary,
    news,
    deals,
    actions,
    prices,
    sections,
    makers,
    coverage,
  };
}

// 수출 업무별 팔로업: 각 업무에 연결된 뉴스를 모음. 뉴스가 있는 업무를 앞으로(그 안에서는 deals 순서), 목록에 없는 업무는 그 뒤
export function groupFollowUps(b) {
  const groups = b.deals.map((d) => ({ ...d, items: [] }));
  for (const n of b.news) {
    if (!n.followUp) continue;
    const name = n.followUp.deal || n.business || '기타 업무';
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push(g = { name, status: '', items: [] });
    g.items.push(n);
  }
  return [...groups.filter((g) => g.items.length), ...groups.filter((g) => !g.items.length)];
}
