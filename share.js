// 게임 링크 공유: 휴대폰은 공유 창(카톡 등), PC는 링크 복사. 결과는 짧은 안내로 보여 줘요.
(() => {
  const gameUrl = id => new URL('g/' + encodeURIComponent(id) + '/', document.baseURI).href;

  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:50;background:#1c1a17;color:#fff6da;font:15px/1.4 Jua,Pretendard,"Apple SD Gothic Neo",system-ui,sans-serif;padding:10px 18px;border-radius:999px;box-shadow:0 6px 18px rgba(0,0,0,.25);transition:opacity .2s;pointer-events:none;max-width:calc(100vw - 32px);text-align:center';
      document.body.append(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t._h);
    t._h = setTimeout(() => (t.style.opacity = '0'), 2200);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const a = document.createElement('textarea');
    a.value = text; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(a); a.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {}
    a.remove();
    return ok;
  }

  window.shareGame = async g => {
    const url = gameUrl(g.id);
    const phone = matchMedia('(pointer: coarse)').matches;
    if (phone && navigator.share) {
      try { await navigator.share({ title: g.title, text: g.title + ' · ' + (window.SITE?.name || ''), url }); return; }
      catch (e) { if (e?.name === 'AbortError') return; }
    }
    toast(await copy(url) ? '링크를 복사했어요. 원하는 곳에 붙여 넣어 주세요.' : url);
  };
})();
