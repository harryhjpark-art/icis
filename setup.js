// 처음 설정: 비밀번호로 잠근 개인 키(key.json)와 공개 키(public-key.json)를 이 기기에서 만듦
const $ = (id) => document.getElementById(id);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const ITER = 800000;

$('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const p = $('p1').value.trim();
  $('err').textContent = '';
  if (p.length < 10) return ($('err').textContent = '10자 이상으로 정해 주세요.');
  if (p !== $('p2').value.trim()) return ($('err').textContent = '두 비밀번호가 다릅니다.');
  $('go').disabled = true;
  $('go').textContent = '만드는 중…';
  try {
    const pair = await crypto.subtle.generateKey(
      { name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true, ['wrapKey', 'unwrapKey']);
    const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(p), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pkcs8);
    new Uint8Array(pkcs8).fill(0);
    $('p1').value = $('p2').value = '';
    const out = {
      'public-key.json': { v: 1, spki: b64(spki) },
      'key.json': { v: 1, s: b64(salt), n: ITER, iv: b64(iv), ct: b64(ct) },
    };
    $('out').value = 'ICIS-BRIEF-SETUP ' + JSON.stringify(out);
    $('f').hidden = true;
    $('done').hidden = false;
  } catch (err) {
    $('err').textContent = '만들지 못했습니다: ' + err.message;
    $('go').disabled = false;
    $('go').textContent = '열쇠 만들기';
  }
});

$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('out').value); $('copy').textContent = '복사했습니다'; }
  catch { $('out').select(); $('copy').textContent = '선택됨 · 길게 눌러 복사하세요'; }
});
