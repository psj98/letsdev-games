# 🎮 letsdev.games

브라우저에서 바로 하는 작은 게임들을 모아 둔 사이트예요. 빌드 도구 없이 정적 파일만으로 동작해서 GitHub Pages, Vercel, Netlify 어디든 그대로 올릴 수 있어요.

## 구조

```
├── index.html        # 홈: 추천 게임, 장르 필터, 검색, 최근에 한 게임
├── play.html         # 플레이 화면: play.html#게임id 로 열면 게임을 화면 가득 실행
├── games.js          # 사이트 이름 + 게임 목록 (새 게임은 여기만 추가)
├── games/            # 사이트에 올라가는 게임 (빌드 결과)
│   └── snow-tree-town/
│       ├── index.html   # 게임 빌드 결과 (한 파일, 자동 생성)
│       └── cover.jpg    # 카드 표지 (16:10, 960×600 정도)
├── projects/         # 게임 소스 (사이트에는 올라가지 않아요)
│   └── snow-tree-town/  # 스노우 트리 타운 소스 · README
├── scripts/          # 로컬 빌드 스크립트
└── .github/workflows/   # 소스가 바뀌면 자동으로 빌드해서 games/ 에 반영
```

## 새 게임 올리기

1. 게임을 빌드해서 `games/<게임id>/index.html` 로 넣어요. (여러 파일이어도 괜찮아요. 폴더째 넣으면 돼요.)
2. 표지 이미지를 `games/<게임id>/cover.jpg` 로 넣어요.
3. `games.js` 의 `GAMES` 배열에 항목을 하나 추가해요.

```js
{
  id: 'snowball-fight',          // games/ 아래 폴더 이름과 같아야 해요
  title: '눈싸움 대작전',
  desc: '한 줄 설명',
  tags: ['캐주얼', '2D'],
  genre: '액션',                  // 장르 필터 버튼에 쓰여요
  devices: '모바일 · PC',
  added: '2027-01-10',
  status: 'live',                // 'soon' 이면 준비 중 카드
  featured: true,                // 홈 맨 위에 크게 보일 게임 (하나만)
  color: '#2a64f6',              // 표지가 뜨기 전 배경색
}
```

### 스노우 트리 타운 고치기

소스는 [`projects/snow-tree-town`](projects/snow-tree-town) 에 있어요. 고쳐서 `main` 에 푸시하면 GitHub Actions 가 빌드해서 `games/snow-tree-town/index.html` 을 갱신하고, Vercel 이 사이트를 다시 배포해요. 자세한 건 [그 폴더의 README](projects/snow-tree-town/README.md) 를 봐요.

```bash
./scripts/update-snow-tree-town.sh   # 로컬에서 미리 볼 때: 빌드해서 games/snow-tree-town 으로 복사
```

`projects/`, `scripts/`, `.github/` 는 `.vercelignore` 로 사이트 배포에서 빠져요.

## 로컬에서 보기

```bash
python3 -m http.server 8000   # http://localhost:8000
```
