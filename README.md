# ICIS 브리핑

ICIS 석유화학 뉴스 데일리·주간 브리핑을 휴대폰에서 보는 웹앱입니다. **꼭 알아야 할 뉴스**를 맨 앞에 두고, 각 뉴스가 **진행 중인 수출 업무에 어떻게 이어지는지**(다음 행동, 담당, 기한)를 함께 보여줍니다. 시장 기록(품목별·지역별·공급 이벤트·제조사 현황)은 빠짐없이 아래에 둡니다.

- 저장소는 공개지만 **브리핑 파일은 모두 암호화**되어 있어 앱 비밀번호 없이는 열 수 없습니다.
- 정적 파일만으로 동작합니다(GitHub Pages). 설치할 패키지 없음, Node.js 22 이상은 암호화 스크립트와 테스트에만 필요.

## 화면 순서
1. 핵심 요약 (데일리 3줄, 주간 5~6줄)
2. **꼭 알아야 할 뉴스** — 관련성 4~5, S&C 관련성 높은 순. 카드마다 영향, S&C 액션, **내 수출 업무 접목**(어떤 업무에 어떻게 이어지는지 + 다음 행동·담당·기한)
3. **수출 업무 팔로업** — 진행 중인 업무별로 관련 뉴스와 다음 행동. 관련 뉴스가 없는 업무도 "관련 뉴스 없음 · 확인 완료"로 표시해 빠진 업무가 없게 함
4. 그 밖의 뉴스 (관련성 1~3)
5. 할 일 (체크 표시는 기기에만 저장)
6. 가격 지표
7. 시장 기록 — 품목별 동향, 지역별 시장, 공급 이벤트 트래커, 일정·리스크, 제조사 현황(★ 파트너사). 문장마다 ICIS 원문 링크
8. 누락 점검 — 확인한 ICIS 기사 수 / 반영한 기사 수 / 제외 기준

## 처음 설정 (한 번만)
1. 앱 주소 뒤에 `setup.html`을 붙여 엽니다.
2. 앱 비밀번호(10자 이상)를 정하면 그 기기에서 잠금 열쇠가 만들어집니다. 비밀번호는 화면 밖으로 나가지 않습니다.
3. 나오는 글자 전체(`ICIS-BRIEF-SETUP …`)를 Claude에게 붙여 넣으면 `key.json`(비밀번호로 잠긴 개인 키)과 `public-key.json`(공개 키)으로 저장소에 넣어 줍니다.

비밀번호를 바꾸려면 같은 과정을 다시 하면 됩니다. 그 뒤에 올라오는 브리핑부터 새 비밀번호로 열립니다.

## 브리핑 올리기 (예약 작업이 하는 일)
1. 브리핑 JSON(평문)을 **저장소 밖**에 만듭니다. 형식은 아래, 예시는 [`docs/example.json`](docs/example.json).
2. `node tools/seal.mjs /경로/브리핑.json` → 형식을 검사하고 `data/YYYYMMDD.json`(주간은 `data/YYYYMMDD-weekly.json`)으로 암호화해 저장. 비밀번호는 필요 없습니다.
3. `npm test` 후 그 파일 하나만 커밋·푸시. 앱이 최근 날짜부터 파일을 찾아 읽으므로 목록 파일은 필요 없습니다.

## 데이터 형식
모든 글은 한글로 씁니다(회사·제품 고유명사와 숫자·단위만 원어).

| 키 | 필수 | 내용 |
|---|---|---|
| `version` | | `1` |
| `kind` | | `"daily"`(기본) / `"weekly"` |
| `date` | ✅ | `"YYYY-MM-DD"` 작성일 (파일 이름과 같아야 함) |
| `period` | | 주간 대상 기간 |
| `title` | | 헤드라인 한 줄 |
| `summary` | ✅ | 핵심 요약, 문자열 배열 |
| `news` | | 뉴스 판단. `{ rank, relevance, business, product, headline, detail, impact, action, links, followUp }` 배열. `relevance` 높은 순으로 표시 |
| `news[].followUp` | | 내 수출 업무 접목. `{ deal, how, next, who, due }` — 어떤 업무(`deal`)에 어떻게 이어지는지(`how`), 다음 행동(`next`), 담당(`who`), 기한(`due`). `how`나 `next`가 있어야 표시 |
| `deals` | | 진행 중인 수출 업무 목록 `{ name, status }`. `followUp.deal`과 같은 이름을 씀. 뉴스가 없는 업무도 "확인 완료"로 표시됨 |
| `actions` | | 할 일 `{ who, what, due, isNew, deal }` |
| `prices` | | 가격 지표 `{ name, value, change }` (단위까지 문자열) |
| `sections` | | 시장 기록 `{ group, title, items: [{ label, text, partner, links }] }`. `group` 예: 품목별 동향 / 지역별 시장 / 공급 이벤트 트래커 / 제품군별 주간 동향 / 다음 주 일정·리스크 |
| `makers` | | 제조사 현황 `{ region, company, detail, partner, links }` |
| `coverage` | | 누락 점검 `{ seen, included, note }` |

**관련성(`relevance`)**: 5·4 = 꼭 알아야 함(맨 앞), 3 = 알아두면 좋음, 2·1 = 참고.

링크는 `https://`로 시작해야 표시됩니다. 모든 값은 글자 그대로 표시됩니다(HTML 해석 안 함).

## 구조
```
index.html, app.js, style.css   앱 화면 (잠금 해제 → 브리핑 목록)
data.js                          데이터 형식 검사·정리 (앱·테스트·스크립트 공용)
vault.js                         암호 풀기 (PBKDF2 → 개인 키 → AES-GCM, gzip)
setup.html, setup.js             처음 설정: 비밀번호로 잠근 열쇠 만들기
tools/seal.mjs                   브리핑 암호화 → data/
key.json, public-key.json        잠긴 개인 키, 공개 키
data/                            암호화된 브리핑
docs/example.json                형식 예시 (평문, 가짜 내용)
test/                            npm test
```
