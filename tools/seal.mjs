// 브리핑 JSON(평문)을 검사하고 암호화해서 data/ 에 저장
// 사용: node tools/seal.mjs /경로/브리핑.json
//  → data/YYYYMMDD.json (데일리) 또는 data/YYYYMMDD-weekly.json (주간)
// 평문 파일은 저장소 안에 두지 마세요. 공개 키(public-key.json)만 있으면 되고 비밀번호는 필요 없습니다.
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { normalize, fileName } from '../data.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const b64 = (buf) => Buffer.from(buf).toString('base64');

export async function seal(raw, publicKey) {
  const pub = await crypto.subtle.importKey('spki', Buffer.from(publicKey.spki, 'base64'), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['wrapKey']);
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, gzipSync(Buffer.from(JSON.stringify(raw))));
  const k = await crypto.subtle.wrapKey('raw', aes, pub, { name: 'RSA-OAEP' });
  return { v: 1, k: b64(k), iv: b64(iv), ct: b64(ct) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = process.argv[2];
  if (!src) { console.error('사용: node tools/seal.mjs /경로/브리핑.json'); process.exit(2); }
  const raw = JSON.parse(await readFile(src, 'utf8'));
  const b = normalize(raw); // 형식이 틀리면 여기서 멈춤
  const publicKey = JSON.parse(await readFile(ROOT + 'public-key.json', 'utf8'));
  if (!publicKey.spki) { console.error('public-key.json 이 아직 설정되지 않았습니다 (README의 처음 설정 참고)'); process.exit(1); }
  const out = `data/${fileName(b)}.json`;
  await writeFile(ROOT + out, JSON.stringify(await seal(raw, publicKey)) + '\n');
  console.log(`저장: ${out}  (뉴스 ${b.news.length}건, 시장 기록 ${b.sections.reduce((a, s) => a + s.items.length, 0)}건)`);
}
