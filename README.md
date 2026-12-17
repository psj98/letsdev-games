# 🎮 letsdev.games

**브라우저에서 바로 하는 작은 게임들을 모아 둔 개인 게임 사이트**예요.
설치도 로그인도 없이, 게임 카드를 누르면 바로 플레이할 수 있어요. 휴대폰과 PC 모두에서 돌아가요.

👉 **사이트 바로가기: https://letsdev-games.vercel.app**

![letsdev.games 홈 화면](docs/home.png)

## ✨ 사이트 소개

- **바로 플레이** — 게임 카드를 누르면 플레이 화면이 열리고, 게임이 화면 가득 실행돼요.
- **화면 가득 플레이** — 게임이 폰·PC 화면을 꽉 채워요. 위쪽의 작은 **‹ 목록** 버튼으로 게임 목록으로 돌아가요.
- **장르 필터 · 검색** — 장르별로 걸러 보거나 이름으로 찾아요.
- **최근에 한 게임** — 최근에 한 게임을 기억해 두었다가 다시 열기 쉽게 보여줘요.
- **새 소식** — 홈 아래쪽에 게임별 최근 업데이트를 최신 것부터 보여줘요.
- **가벼운 정적 사이트** — 빌드 도구 없이 HTML·JS 파일만으로 동작하고, Vercel 에 자동으로 배포돼요.

## 🕹 게임 목록

| | 게임 | 소개 |
| --- | --- | --- |
| <a href="https://letsdev-games.vercel.app/g/snow-tree-town/"><img src="games/snow-tree-town/cover.jpg" width="280" alt="스노우 트리 타운"></a> | **[스노우 트리 타운](https://letsdev-games.vercel.app/g/snow-tree-town/)**<br>3D · 오픈월드 · 크리스마스<br>모바일 · PC | 눈 내리는 크리스마스 마을을 돌아다니며 재료를 모아 나만의 트리를 꾸미고, 눈덩이를 굴려 눈사람을 만드는 3D 오픈월드 게임이에요.<br>탈것, 스케이트장, 주민·동물과 인사하기, 사진 모드, 낮과 밤까지 담겨 있어요.<br>📂 소스와 자세한 설명: [`projects/snow-tree-town`](projects/snow-tree-town) |
| <a href="https://letsdev-games.vercel.app/g/jamojamo/"><img src="games/jamojamo/cover.jpg" width="280" alt="자모자모"></a> | **[자모자모](https://letsdev-games.vercel.app/g/jamojamo/)**<br>단어 · 퍼즐 · 매일<br>모바일 · PC | 하루에 한 단어, 자음·모음 6칸을 6번 안에 맞히는 단어 게임이에요. 한국 시간 자정마다 문제가 바뀌고, 맞힌 날은 깃허브 잔디처럼 쌓여요.<br>단어는 표준국어대사전에 있는 것만 넣을 수 있어요.<br>📂 단어 목록과 설명: [`projects/jamojamo`](projects/jamojamo) |
| <a href="https://letsdev-games.vercel.app/g/ice-age-train/"><img src="games/ice-age-train/cover.jpg" width="280" alt="빙하기 열차"></a> | **[빙하기 열차](https://letsdev-games.vercel.app/g/ice-age-train/)**<br>도트 · 생존 · 턴제<br>모바일(가로) · PC | 얼어붙은 세상을 멈추지 않고 달리는 열차에서 연료·식량·온기를 지키며 하루라도 더 버티는 도트 생존 게임이에요.<br>승객을 칸에 배치하고, 칸을 이어 붙이고, 역에서 탐색하며 끝없이 버텨요.<br>📂 기획과 설명: [`games/ice-age-train`](games/ice-age-train) |
| 🎲 | **다음 게임** | 새 게임을 만들고 있어요. 곧 여기에서 만나요! |

## 🆕 최근 업데이트

- **12.16 스노우 트리 타운** — 캐릭터 아래에 생기던 반달 모양을 없앴어요 (도로·오솔길은 반투명 처리에서 빼요).
- **12.15 자모자모** — 글씨체를 하나로 정리하고 결과 창 버튼을 다듬었어요. 홈 카드에서 오늘 풀었는지와 연속 기록을 볼 수 있고, PC에서는 한 해 잔디가 가로 스크롤 없이 한 번에 보여요.
- **12.15 스노우 트리 타운** — 낚시하는 마을 사람들, 큰 물고기와 힘겨루기, 첫 낚시 안내가 생겼어요. 캐릭터를 가리는 건물·나무는 반투명해지고 지도에 내 위치가 크게 보여요. 조작키 F/E, PC 시작 화면의 '조작법 보기'도 추가했어요.
- **12.15 빙하기 열차** — 모드 이름을 생존 모드 / 일일 모드로 바꾸고, 자원을 누르면 설명이 나와요.
- **12.15 사이트** — 자동 배포를 cron-job.org(매일 새벽 5시)로 옮겼어요. 홈에 '새 소식'이 생겼어요.
- **12.14 스노우 트리 타운** — 서쪽 큰 얼음 낚시터, 물고기 도감, 밤에만 잡히는 달빛 송어, 더 화려한 불꽃놀이.
- **12.14 빙하기 열차** — 새 게임으로 올라왔어요. 노선도·무전 목표, 상인 열차, 기록 해금, 하루 한 판 일일 모드, 배경 음악도 있어요.

더 이전 소식은 `games.js` 의 `NEWS` 에 있어요.

## 📁 저장소 구조

```
├── index.html        # 홈: 추천 게임, 장르 필터, 검색, 최근에 한 게임 (추천 게임·목록은 미리 그려 둠)
├── home.js           # 홈을 그리는 틀 (브라우저와 미리 그리기 스크립트가 같이 써요)
├── play.html         # 플레이 화면: play.html#게임id 로 열면 게임을 화면 가득 실행
├── g/<게임id>/       # 게임별 주소 (play.html 에 공유 미리보기를 붙여 자동 생성, scripts/make-game-pages.mjs)
├── 404.html          # 없는 주소로 들어왔을 때 보이는 안내 페이지
├── robots.txt · sitemap.xml # 검색엔진용 (sitemap 에 홈 주소)
├── games.js          # 사이트 이름 + 게임 목록 (새 게임은 여기만 추가)
├── share.js          # 게임 링크 공유 (휴대폰은 공유 창, PC는 링크 복사)
├── fonts/            # 글꼴(OFL). 홈·404·불러오는 화면은 쓰는 글자만 남긴 home-*/play-*.woff2, 빙하기 열차는 games/ice-age-train/fonts/ (scripts/make-site-fonts.py), 스노우 트리 타운은 games/snow-tree-town/fonts/ (scripts/make-snow-fonts.py, 빌드 때 자동)
├── icons/            # 사이트 아이콘(탭, 홈 화면), 링크 공유 미리보기 이미지(og.jpg)
├── manifest.webmanifest # 홈 화면에 추가하면 앱처럼 열리게 하는 설정
├── games/            # 사이트에 올라가는 게임 (빌드 결과)
│   ├── jamojamo/        # 자모자모: index.html(게임) + words/·valid.js(정답·단어, 자동 생성)
│   ├── ice-age-train/   # 빙하기 열차: index.html 한 파일(빌드 없음) + 기획 README
│   └── snow-tree-town/
│       ├── index.html   # 게임 빌드 결과 (한 파일, 자동 생성)
│       ├── cover.jpg    # 표지 원본 (16:10, 960×600 정도). 링크 공유 미리보기에 써요
│       └── cover.webp · cover-640.webp  # 화면에 쓰는 가벼운 표지 (자동 생성, scripts/make-covers.py)
├── projects/         # 게임 소스 (사이트에는 올라가지 않아요)
│   ├── jamojamo/        # 자모자모 정답 단어 목록 · README
│   └── snow-tree-town/  # 스노우 트리 타운 소스 · README
├── scripts/          # 로컬 빌드 스크립트
├── docs/             # README 이미지
└── .github/workflows/   # 게임 소스가 바뀌면 자동으로 빌드해서 games/ 에 반영
```

`projects/`, `scripts/`, `docs/`, `.github/` 는 `.vercelignore` 로 사이트 배포에서 빠져요.

## 🚀 배포 흐름

1. `main` 에 푸시해도 사이트는 **바로 배포되지 않아요** (`vercel.json` 에서 Vercel 자동 배포를 꺼 두었어요).
2. 게임 소스(`projects/<게임id>/`)를 고쳐서 푸시하면 GitHub Actions 가 빌드해서 `games/<게임id>/index.html` 을 갱신하고 커밋해요.
   - 지금은 스노우 트리 타운만 자동 빌드돼요 (`.github/workflows/build-snow-tree-town.yml`).
3. **매일 새벽 5시(한국 시간)** 에 사이트를 배포해요. cron-job.org 가 Vercel Deploy Hook 을 직접 불러요 (GitHub 예약 실행은 몇 시간씩 늦어서 안 써요).
   - 바뀐 게 없는 날에도 같은 내용으로 한 번 배포돼요. 사이트에는 영향이 없어요.
   - Vercel 의 Deploy Hook 주소가 저장소 Secrets 의 `VERCEL_DEPLOY_HOOK` 에 있어야 동작해요.
   - 만드는 법: Vercel → 프로젝트 Settings → Git → **Deploy Hooks** 에서 이름(예: `nightly`)과 브랜치 `main` 으로 만들고, 나온 주소를 GitHub 저장소 Settings → Secrets and variables → Actions → **New repository secret** 에 `VERCEL_DEPLOY_HOOK` 이라는 이름으로 넣어요.
   - 지금 바로 배포하려면 GitHub → Actions → **지금 배포** → *Run workflow* 를 눌러요.

## ➕ 새 게임 올리기

1. 게임을 빌드해서 `games/<게임id>/index.html` 로 넣어요. (여러 파일이어도 괜찮아요. 폴더째 넣으면 돼요.)
   - 소스도 이 저장소에서 관리하려면 `projects/<게임id>/` 에 넣고, 자동 빌드 워크플로를 하나 복사해 경로만 바꿔요.
2. 표지 이미지를 `games/<게임id>/cover.jpg` 로 넣어요.
3. `games.js` 의 `GAMES` 배열에 항목을 하나 추가해요. 이 README 의 게임 목록에도 한 줄 추가해 주세요.

```js
{
  id: 'snowball-fight',          // games/ 아래 폴더 이름과 같아야 해요
  title: '눈싸움 대작전',
  desc: '한 줄 설명',
  tags: ['캐주얼', '2D'],
  genre: '액션',                  // 장르 필터 버튼에 쓰여요
  devices: '모바일 · PC',
  time: '한 판 3분',              // 홈 카드·불러오는 화면에 보여요
  controls: '터치 · 키보드',
  added: '2027-01-10',
  status: 'live',                // 'soon' 이면 준비 중 카드
  featured: true,                // 홈 맨 위에 크게 보일 게임 (하나만)
  color: '#2a64f6',              // 표지가 뜨기 전 배경색
}
```

4. 푸시하면 GitHub Actions(**게임 페이지 만들기**)가 알아서 해요:
   - WebP 표지(`cover.webp`, `cover-640.webp`) 만들기 — 직접: `python3 scripts/make-covers.py`
   - 게임 주소 `g/<게임id>/` 만들기, 홈(`index.html`)의 추천 게임·목록 미리 그리기 — 직접: `node scripts/make-game-pages.mjs`

   `g/<게임id>/` 주소를 공유하면 카톡 등에서 그 게임의 제목·설명·표지가 미리보기로 떠요.

## 💻 로컬에서 보기

```bash
python3 -m http.server 8000          # http://localhost:8000
./scripts/update-snow-tree-town.sh   # 스노우 트리 타운을 빌드해서 games/ 에 반영 (미리 볼 때)
```

## 방문 통계

Vercel Web Analytics 스크립트가 홈·플레이·404 페이지에 들어 있어요. Vercel 대시보드의 프로젝트 → **Analytics** 에서 켜면 집계가 시작돼요. 플레이 화면은 게임별로 `/play/<게임id>` 로 집계돼요.

홈의 장르 버튼과 검색창은 플레이 가능한 게임이 4개 이상일 때만 보여요 (`index.html` 의 `FILTER_MIN`).

## 홈 화면 규칙

- **새 게임 딱지:** `games.js` 의 `added` 날짜부터 14일 동안만 보여요 (`home.js` 의 `NEW_DAYS`).
- **최근에 한 게임:** 플레이 가능한 게임이 2개 이상일 때만 보여요.
- **새 소식:** `games.js` 의 `NEWS` 맨 위에 `{ date, game, text }` 를 추가해요. 홈에는 최신 4개만 보이고, `game` 을 넣으면 그 게임 링크가 붙어요.
- **공유하기:** 홈의 추천 게임 옆, 그리고 플레이 화면의 게임 시작 화면 오른쪽 위에 있어요. `g/<게임id>/` 주소를 공유해요.
- **게임 미리 받기:** 홈을 보는 동안 추천 게임을, 다른 카드는 손가락·마우스를 올리면 미리 받아 둬요. 데이터 절약 모드와 2G 에서는 받지 않아요.

## 캐시

`vercel.json` 에서 정해요. 글꼴 파일은 1년, 아이콘·표지는 하루(그 뒤 일주일은 쓰면서 새로 확인), `games.js`·`home.js`·`share.js`·`fonts.css` 는 5분. 페이지(HTML)와 게임 파일은 매번 바뀌었는지 확인해요.
아이콘을 바꾸면 페이지들의 아이콘 주소 뒤 `?v=` 숫자를 올려 주세요.
