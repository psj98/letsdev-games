// 사이트 이름과 게임 목록. 새 게임을 올릴 때는 이 파일만 고치면 돼요.
window.SITE = {
  name: 'letsdev.games',
  tagline: '브라우저에서 바로 하는 작은 게임들',
};

// status: 'live' 는 플레이 가능, 'soon' 은 준비 중 카드로 보여요.
// time 은 한 판에 걸리는 시간, controls 는 조작법이에요. 홈 카드와 게임 불러오는 화면에 보여요.
// path 는 games/ 아래 폴더 이름이에요. 그 폴더에 index.html 과 cover.jpg 를 넣어 주세요.
window.GAMES = [
  {
    id: 'snow-tree-town',
    title: '스노우 트리 타운',
    desc: '눈 내리는 크리스마스 마을을 돌아다니며 재료를 모아 나만의 트리를 꾸미고, 눈덩이를 굴려 눈사람을 만들어요.',
    tags: ['3D', '오픈월드', '크리스마스'],
    genre: '어드벤처',
    devices: '모바일 · PC',
    time: '자유롭게 · 자동 저장',
    controls: '터치 조이스틱 · 키보드 WASD/방향키',
    added: '2026-12-08',
    status: 'live',
    featured: true,
    color: '#1f5e45',
  },
  {
    id: 'jamojamo',
    title: '자모자모',
    desc: '하루에 한 단어, 자음·모음 6칸을 6번 안에 맞혀요. 맞힌 날은 잔디처럼 쌓여요.',
    tags: ['단어', '퍼즐', '매일'],
    genre: '퍼즐',
    devices: '모바일 · PC',
    time: '하루 한 판 · 3분',
    controls: '화면 자판 터치 · 키보드 입력',
    added: '2026-12-09',
    status: 'live',
    color: '#3a9a4f',
  },
  {
    id: 'ice-age-train',
    title: '빙하기 열차',
    desc: '멈추면 얼어 죽는다. 얼어붙은 세상을 달리는 열차에서 칸을 늘리고 승객을 지키며 하루라도 더 버텨요.',
    tags: ['도트', '생존', '턴제'],
    genre: '전략',
    devices: '모바일(가로) · PC',
    time: '한 턴 1~2분 · 자동 저장',
    controls: '탭 · 끌어다 놓기 · 마우스',
    added: '2026-12-14',
    status: 'live',
    color: '#24375e',
  },
  {
    id: 'next-game',
    title: '다음 게임',
    desc: '새 게임을 만들고 있어요. 곧 여기에서 만나요!',
    tags: [],
    genre: '준비 중',
    devices: '',
    added: '',
    status: 'soon',
    color: '#2a64f6',
  },
];

// 홈의 '새 소식'. 맨 위가 최신이에요. game 에 게임 id 를 넣으면 그 게임으로 가는 링크가 붙어요.
window.NEWS = [
  { date: '2026-12-15', game: 'jamojamo', text: '글씨체가 하나로 깔끔해지고 결과 창 버튼이 정리됐어요. 홈 카드에서 오늘 풀었는지와 연속 기록을 볼 수 있어요.' },
  { date: '2026-12-15', game: 'snow-tree-town', text: '낚시터에 낚시하는 마을 사람들이 생기고, 큰 물고기와 힘겨루기를 해요. 캐릭터를 가리는 건물·나무는 반투명해지고 지도에 내 위치가 크게 보여요.' },
  { date: '2026-12-14', game: 'snow-tree-town', text: '서쪽에 큰 얼음 낚시터가 생겼어요. 물고기 도감, 밤에만 잡히는 달빛 송어, 더 화려해진 불꽃놀이도 있어요.' },
  { date: '2026-12-14', game: 'ice-age-train', text: '빙하기 열차에 노선도·무전 목표, 상인 열차, 기록 해금, 하루 한 판 "일일 모드", 배경 음악이 생겼어요.' },
  { date: '2026-12-14', game: 'ice-age-train', text: '새 게임 빙하기 열차가 올라왔어요. 멈추면 얼어 죽는 열차에서 하루라도 더 버텨 보세요.' },
  { date: '2026-12-14', game: 'jamojamo', text: '인터넷이 없어도 할 수 있고, 결과를 이미지로 공유할 수 있어요.' },
  { date: '2026-12-12', game: 'snow-tree-town', text: '캠프파이어 옆 얼음 낚시, 펫 꾸미기, 밤하늘 오로라와 불꽃놀이가 생겼어요.' },
  { date: '2026-12-11', game: 'jamojamo', text: '다크 모드와 색약 모드, 정답 단어 뜻풀이가 생겼어요.' },
  { date: '2026-12-11', text: '사이트에 다크 모드 버튼이 생겼어요.' },
  { date: '2026-12-09', game: 'jamojamo', text: '새 게임 자모자모가 올라왔어요.' },
  { date: '2026-12-08', game: 'snow-tree-town', text: '첫 게임 스노우 트리 타운이 올라왔어요.' },
];
