"""사이트 공용 화면(홈, 게임 불러오는 화면)용 작은 글꼴을 만들어요.

공용 글꼴(fonts/fonts.css)은 글자 범위마다 조각을 따로 받아서, 홈은 프리텐다드·주아 조각을 수십 개,
게임 불러오는 화면도 8개쯤(약 200 KB) 받아요. 그래서 그 화면에 나올 글자만 담은 파일을 만들어 먼저 써요.

- fonts/play-title.woff2, fonts/play-body.woff2 — 게임 불러오는 화면(play.html, g/<게임id>/)
- fonts/home-title.woff2, fonts/home-body.woff2 — 홈(index.html), 404.html
- games/ice-age-train/fonts/jua.woff2, extra.woff2 — 빙하기 열차 (주아 하나로 그리고, 주아에 없는 글자만 프리텐다드로)
  title = 주아에서 줄인 판, body = 프리텐다드에서 줄인 판 (OFL 예약 이름 때문에 글꼴 이름은 'Play Body', 'Home Body')

담는 글자: 그 화면 HTML 에 적힌 글자(주석·메타 태그 빼고) + 화면을 그리는 스크립트의 글자
+ games.js 의 사이트 이름·게임 이름·설명·조작법 등 + 영문·숫자·문장 부호.
검색창에 친 글자처럼 빠진 글자는 공용 글꼴로 이어서 보여 줘서 깨지지 않아요.
games.js, play.html, index.html, home.js 를 고치면 다시 실행해요. (GitHub Actions '게임 페이지 만들기'가 자동으로도 해요.)

실행: python3 scripts/make-site-fonts.py   (pip install fonttools brotli 가 필요해요)
"""
import re, sys
sys.dont_write_bytecode = True
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fontsubset import root, build, jua, pretendard, licenses, BASE, keep, ranges, TTFont


def visible(html):  # 주석·메타 태그처럼 화면에 안 나오는 글은 빼요
    return re.sub(r'<!--.*?-->|/\*.*?\*/|(?<![:\'"])//[^\n]*|<meta[^>]*>|<title>.*?</title>', '', html, flags=re.S)

read = lambda name: (root / name).read_text()
ascii_punct = {c for c in BASE if not '\u3131' <= c <= '\u3163'}  # 자모는 이 화면들에 안 나와요

# 게임 불러오는 화면: 게임 이름·조작법만 나와요
shown = re.findall(r"\b(?:name|title|controls|tagline)\s*:\s*'([^']*)'", read('games.js'))
play = ascii_punct | keep(visible(read('play.html'))) | keep(''.join(shown))
build(jua(), play, root / 'fonts' / 'play-title.woff2', family='Play Title')
build(pretendard(), play, root / 'fonts' / 'play-body.woff2', {"wght": 400}, 'Play Body')

# 홈: 화면 글과 홈을 그리는 스크립트, games.js 전체(설명·태그·소식 등)
home = ascii_punct | keep(visible(read('index.html'))) | keep(visible(read('home.js'))) | keep(visible(read('share.js'))) | keep(visible(read('games.js'))) | keep(visible(read('404.html')))
build(jua(), home, root / 'fonts' / 'home-title.woff2', family='Home Title')
build(pretendard(), home, root / 'fonts' / 'home-body.woff2', {"wght": (400, 700)}, 'Home Body')
licenses(root / 'fonts')

# 빙하기 열차: 게임 파일(index.html, 스크립트 포함)에 적힌 모든 글자
ice_dir = root / 'games' / 'ice-age-train'
ice_page = (ice_dir / 'index.html').read_text()
ice = ascii_punct | keep(visible(ice_page))
jua_cmap = set(map(chr, TTFont(jua()).getBestCmap()))
ice_extra = {c for c in ice if c not in jua_cmap and c.strip()}
build(jua(), ice & jua_cmap, ice_dir / 'fonts' / 'jua.woff2', family='Ice Title')
build(pretendard(), ice_extra, ice_dir / 'fonts' / 'extra.woff2', {"wght": (400, 700)}, 'Ice Extra')
licenses(ice_dir / 'fonts')
rules = ('\n@font-face{font-family:IceTitle;src:url(fonts/jua.woff2) format("woff2");font-display:swap}'
         '\n@font-face{font-family:IceExtra;src:url(fonts/extra.woff2) format("woff2-variations"),url(fonts/extra.woff2) format("woff2");'
         f'font-weight:400 700;font-display:swap;unicode-range:{ranges(ice_extra)}}}\n')
start, end = '/* fonts:start */', '/* fonts:end */'
a, b = ice_page.index(start) + len(start), ice_page.index(end)
if ice_page[a:b] != rules:
    (ice_dir / 'index.html').write_text(ice_page[:a] + rules + ice_page[b:])
    print('games/ice-age-train/index.html: @font-face 를 다시 적었어요')
