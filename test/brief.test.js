import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { normalize, groupFollowUps, relevanceLabel, recentKeys, fileName } from '../data.js';
import { unlock, open } from '../vault.js';
import { seal } from '../tools/seal.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const example = async () => JSON.parse(await readFile(ROOT + 'docs/example.json', 'utf8'));
const b64 = (buf) => Buffer.from(buf).toString('base64');

test('예시 파일: 꼭 알아야 할 뉴스가 관련성 순으로 앞에', async () => {
  const b = normalize(await example(), '20261223');
  assert.equal(b.kind, 'daily');
  assert.deepEqual(b.news.map((n) => n.relevance), [5, 4, 4, 3, 1]);
  assert.equal(b.news[0].followUp.deal, 'PET/PTA 유럽 거래처');
  assert.equal(fileName(b), '20261223');
  assert.deepEqual([b.coverage.seen, b.coverage.included], [120, 64]);
});

test('수출 업무 팔로업: 모든 진행 업무를 보여주고, 뉴스 없는 업무는 빈 목록', async () => {
  const groups = groupFollowUps(normalize(await example()));
  assert.equal(groups.length, 6);
  assert.deepEqual(groups.map((g) => g.items.length), [1, 1, 1, 0, 0, 0]);
  assert.deepEqual(groups.slice(3).map((g) => g.name), ['폴리부텐 유럽 판매', 'PIA 미국 입찰', 'EVA 공급']);
  const extra = groupFollowUps(normalize({ date: '2026-12-23', summary: ['a'], news: [{ headline: 'x', followUp: { deal: '새 업무', how: '의미' } }] }));
  assert.deepEqual(extra.map((g) => g.name), ['새 업무']);
});

test('필수 항목 검사와 잘못된 값 정리', () => {
  assert.throws(() => normalize({ summary: ['a'] }), /date/);
  assert.throws(() => normalize({ date: '2026-12-23', summary: [] }), /summary/);
  assert.throws(() => normalize({ date: '2026-12-23', summary: ['a'] }, '20261224'), /파일 이름/);
  const b = normalize({
    kind: 'weekly', date: '2026-12-18', summary: ['a'],
    news: [{ headline: 'h', relevance: 9, links: ['javascript:x', 'https://a.example/'], followUp: { deal: 'd' } }, { relevance: 5 }],
  });
  assert.equal(fileName(b), '20261218-weekly');
  assert.equal(b.news.length, 1);
  assert.equal(b.news[0].relevance, 5);
  assert.deepEqual(b.news[0].links, ['https://a.example/']);
  assert.equal(b.news[0].followUp, null); // how/next 없으면 팔로업 없음
  assert.equal(relevanceLabel(4).text, '꼭 알아야 함');
  assert.equal(relevanceLabel(0), null);
  assert.deepEqual(recentKeys(new Date(2026, 0, 2), 0, 2), ['20260102', '20260101']);
});

test('암호화 → 비밀번호로 열기 (설정 화면과 같은 방식)', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['wrapKey', 'unwrapKey']);
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('correct horse 42'), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 1000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const box = { v: 1, s: b64(salt), n: 1000, iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, pkcs8)) };

  const raw = await example();
  const env = await seal(raw, { spki: b64(spki) });
  assert.ok(!JSON.stringify(env).includes('예시')); // 평문이 남지 않음
  const priv = await unlock(' correct horse 42 ', box);
  assert.deepEqual(await open(priv, env), raw);
  await assert.rejects(() => unlock('wrong password', box));
});

test('data/ 의 파일은 모두 암호화된 형태', async () => {
  for (const f of await readdir(ROOT + 'data')) {
    if (!f.endsWith('.json')) continue;
    assert.match(f, /^\d{8}(-weekly)?\.json$/, f);
    const env = JSON.parse(await readFile(ROOT + 'data/' + f, 'utf8'));
    assert.deepEqual(Object.keys(env).sort(), ['ct', 'iv', 'k', 'v'], f);
  }
});
