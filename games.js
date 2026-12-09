// 사이트 이름과 게임 목록. 새 게임을 올릴 때는 이 파일만 고치면 돼요.
window.SITE = {
  name: 'letsdev.games',
  tagline: '브라우저에서 바로 하는 작은 게임들',
};

// status: 'live' 는 플레이 가능, 'soon' 은 준비 중 카드로 보여요.
// path 는 games/ 아래 폴더 이름이에요. 그 폴더에 index.html 과 cover.jpg 를 넣어 주세요.
window.GAMES = [
  {
    id: 'snow-tree-town',
    title: '스노우 트리 타운',
    desc: '눈 내리는 크리스마스 마을을 돌아다니며 재료를 모아 나만의 트리를 꾸미고, 눈덩이를 굴려 눈사람을 만들어요.',
    tags: ['3D', '오픈월드', '크리스마스'],
    genre: '어드벤처',
    devices: '모바일 · PC',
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
    added: '2026-12-09',
    status: 'live',
    color: '#3a9a4f',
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
