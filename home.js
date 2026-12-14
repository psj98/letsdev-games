// 홈 화면을 그리는 틀. 브라우저와 scripts/make-game-pages.mjs(미리 그려 두기)가 같이 써요.
// 그래서 document 를 쓰지 않고 HTML 문자열만 만들어요.
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = g => encodeURIComponent(g.id);
  const playUrl = g => 'g/' + id(g) + '/'; // 게임마다의 주소: 링크를 공유하면 그 게임의 제목·표지가 미리보기로 떠요
  const dir = g => 'games/' + id(g) + '/';
  const ymd = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };

  // '새 게임' 딱지는 올린 날부터 이 기간 동안만 보여요.
  const NEW_DAYS = 14;
  const isNew = (g, now = Date.now()) => { if (!g.added) return false; const [y, m, d] = g.added.split('-').map(Number); return (now - new Date(y, m - 1, d).getTime()) / 864e5 < NEW_DAYS; };

  // 표지: 휴대폰은 640px WebP, 넓은 화면은 960px WebP. WebP 가 없으면 cover.jpg 로 바꿔요.
  const fallback = `this.onerror=null;this.removeAttribute('srcset');this.src='`;
  const img = (g, sizes, extra) => `<img src="${dir(g)}cover-640.webp" srcset="${dir(g)}cover-640.webp 640w, ${dir(g)}cover.webp 960w" sizes="${sizes}" width="960" height="600" ${extra} onerror="${fallback}${dir(g)}cover.jpg'">`;

  const playIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3l12 7-12 7z" fill="currentColor"/></svg>';
  const shareIcon = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13V3M6 7l4-4 4 4M4 11v5h12v-5"/></svg>';
  const soonIcon = '<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="18" width="52" height="30" rx="15"/><path d="M18 28v10M13 33h10"/><circle cx="44" cy="30" r="2.5" fill="currentColor"/><circle cx="50" cy="36" r="2.5" fill="currentColor"/></svg>';

  const live = GAMES => GAMES.filter(g => g.status === 'live');
  const featured = GAMES => { const l = live(GAMES); return l.find(g => g.featured) || l[0]; };

  const featHtml = (g, now) => !g ? '' : `
      <a class="cart" href="${playUrl(g)}" aria-label="${esc(g.title)} 플레이">
        <div class="shot" style="--tone:${esc(g.color)}">${img(g, '(max-width: 760px) 92vw, 680px', `alt="${esc(g.title)} 게임 화면" fetchpriority="high"`)}<span class="badge"${isNew(g, now) ? '' : ' hidden'}>새 게임</span></div>
      </a>
      <div>
        <h1>${esc(g.title)}</h1>
        <p>${esc(g.desc)}</p>
        <ul class="tags">${g.tags.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
        <div class="meta"><span>장르 <b>${esc(g.genre)}</b></span><span>기기 <b>${esc(g.devices)}</b></span>${g.added ? `<span>올린 날 <b>${esc(ymd(g.added))}</b></span>` : ''}</div>
        ${info(g)}
        <div class="acts"><a class="btn" href="${playUrl(g)}">${playIcon}지금 플레이</a><button type="button" class="btn2" id="shareFeat">${shareIcon}공유하기</button></div>
      </div>
  `;

  // 한 판 시간·조작법
  const clockIcon = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="7.5"/><path d="M10 6v4l2.5 2"/></svg>';
  const padIcon = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="16" height="9" rx="4.5"/><path d="M6 9v3M4.5 10.5h3"/><circle cx="13" cy="9.5" r=".6" fill="currentColor"/><circle cx="15" cy="11.5" r=".6" fill="currentColor"/></svg>';
  const info = g => (g.time || g.controls) ? `<ul class="info">${g.time ? `<li>${clockIcon}<span><span class="sr">한 판 </span>${esc(g.time)}</span></li>` : ''}${g.controls ? `<li>${padIcon}<span><span class="sr">조작 </span>${esc(g.controls)}</span></li>` : ''}</ul>` : '';

  // 즐겨찾기 하트: 카드 링크 안에 버튼을 넣을 수 없어서 카드를 한 겹 감싸요
  const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.6 4.5 7.1 4.5c2 0 3.5 1.1 4.9 2.9 1.4-1.8 2.9-2.9 4.9-2.9 3.5 0 5.7 3.5 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>';
  const favBtn = (g, on) => `<button type="button" class="fav" data-fav="${esc(g.id)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${esc(g.title)} 즐겨찾기">${heart}</button>`;

  const cardHtml = (g, favs) => g.status !== 'live' ? `
      <div class="card soon"><div class="soonart">${soonIcon}</div>
        <div class="body"><h3>${esc(g.title)}</h3><p>${esc(g.desc)}</p></div></div>` : `
      <div class="cw"><a class="card" href="${playUrl(g)}" data-id="${esc(g.id)}">
        <div class="shot" style="--tone:${esc(g.color)}">${img(g, '(max-width: 600px) 92vw, 320px', 'alt="" loading="lazy" decoding="async"')}</div>
        <div class="body"><h3>${esc(g.title)}</h3><p>${esc(g.desc)}</p>${info(g)}
          <div class="foot"><span>${esc(g.genre)} · ${esc(g.devices)}</span><span class="go">플레이 ▶</span></div></div>
      </a>${favBtn(g, favs && favs.includes(g.id))}</div>`;

  const gridHtml = (GAMES, genre = '전체', q = '', favs = []) => {
    const list = GAMES.filter(g => {
      if (g.status !== 'live') return genre === '전체' && !q;
      if (genre !== '전체' && g.genre !== genre) return false;
      if (q && !(g.title + ' ' + g.tags.join(' ')).toLowerCase().includes(q)) return false;
      return true;
    });
    return list.length ? list.map(g => cardHtml(g, favs)).join('') + '\n      ' : '<p class="empty">찾는 게임이 없어요.</p>';
  };

  // 새 소식: 최신 것부터 n 개
  const newsHtml = (NEWS = [], GAMES = [], n = 4) => NEWS.slice(0, n).map(x => {
    const g = x.game && GAMES.find(g => g.id === x.game && g.status === 'live');
    const [y, m, d] = String(x.date).split('-').map(Number);
    return `<li><time datetime="${esc(x.date)}">${m}.${d}</time><p>${g ? `<a href="${playUrl(g)}">${esc(g.title)}</a> ` : ''}${esc(x.text)}</p></li>`;
  }).join('');

  root.HOME = { esc, playUrl, dir, isNew, live, featured, featHtml, gridHtml, newsHtml, NEW_DAYS };
})(typeof window !== 'undefined' ? window : globalThis);
