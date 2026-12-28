// 암호화된 브리핑 열기 (브라우저와 테스트가 같이 씀)
// key.json: 비밀번호(PBKDF2 → AES-GCM)로 잠근 개인 키
// data/*.json: 개인 키(RSA-OAEP)로만 풀리는 AES-GCM 키로 잠근 gzip JSON
const bin = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export async function unlock(password, box) {
  if (!box || !box.s || !box.ct) throw new Error('key-missing');
  const input = new TextEncoder().encode(String(password).trim());
  const base = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveKey']);
  input.fill(0);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: bin(box.s), iterations: box.n, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin(box.iv) }, key, bin(box.ct));
  try {
    // 기기에 기억해도 밖으로 꺼낼 수 없는 키로 만듦
    return await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['unwrapKey']);
  } finally {
    new Uint8Array(pkcs8).fill(0);
  }
}

export async function open(privateKey, env) {
  const aes = await crypto.subtle.unwrapKey('raw', bin(env.k), privateKey, { name: 'RSA-OAEP' }, { name: 'AES-GCM' }, false, ['decrypt']);
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin(env.iv) }, aes, bin(env.ct));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).json();
}
