"""스노우 트리 타운 전용 글꼴(games/snow-tree-town/fonts/)을 만들어요.

빌드한 games/snow-tree-town/index.html 에 나오는 글자만 남겨서
- fonts/jua.woff2        — 주아 (게임 화면 대부분)
- fonts/pretendard.woff2 — 프리텐다드: 영문·숫자·문장 부호와 주아에 없는 글자 (몇 군데 작은 글씨)
를 만들고, 빌드한 index.html 의 공용 글꼴 줄(/fonts/fonts.css)을 이 두 글꼴로 바꿔 넣어요.
글꼴 이름은 그대로 Jua·Pretendard 로 불러서, 캔버스에 쓰는 글씨(ctx.font = '... Jua')도 그대로 이 글꼴을 써요.
사이트 밖에서 열어 fonts/ 가 없으면 예전처럼 구글 폰트의 주아로 바꿔요(__fontsAlt).

소스(projects/snow-tree-town)는 건드리지 않아요. GitHub Actions '스노우 트리 타운 빌드'가 빌드 뒤에 실행해요.
실행: python3 scripts/make-snow-fonts.py   (pip install fonttools brotli 가 필요해요)
"""
import re, sys
sys.dont_write_bytecode = True
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fontsubset import root, build, jua, pretendard, licenses, keep, ranges, TTFont

game = root / 'games' / 'snow-tree-town'
page_path = game / 'index.html'
page = page_path.read_text(encoding='utf-8')
link = re.search(r'<link rel="stylesheet" href="/fonts/fonts\.css"[^>]*>', page)
if not link:
    sys.exit('바꿀 공용 글꼴 줄(/fonts/fonts.css)이 없어요. 이미 바꿨거나 소스가 달라졌어요.')

chars = {c for c in keep(page) if c.strip()} | set(' ')
ascii_ = {chr(c) for c in range(0x20, 0x7F)}
jcmap = set(map(chr, TTFont(jua()).getBestCmap()))
jua_chars = (chars | ascii_) & jcmap
pt_chars = ascii_ | {c for c in chars - jcmap if ord(c) < 0x1F000}  # 그림 글자(이모지)는 기기 글꼴로
build(jua(), jua_chars, game / 'fonts' / 'jua.woff2', family='Snow Title')
build(pretendard(), pt_chars, game / 'fonts' / 'pretendard.woff2', {"wght": (400, 800)}, 'Snow Body')
licenses(game / 'fonts')

css = (f'@font-face{{font-family:Jua;src:url(fonts/jua.woff2) format("woff2");font-display:swap;unicode-range:{ranges(jua_chars)}}}'
       '@font-face{font-family:Pretendard;src:url(fonts/pretendard.woff2) format("woff2-variations"),url(fonts/pretendard.woff2) format("woff2");'
       f'font-weight:400 800;font-display:swap;unicode-range:{ranges(pt_chars)}}}')
new = ('<link rel="preload" href="fonts/jua.woff2" as="font" type="font/woff2" crossorigin>'
       f'<style>{css}</style>'
       # fonts/ 가 없는 곳(사이트 밖)에서 열면 구글 폰트 주아로
       "<script>document.fonts&&document.fonts.load('16px Jua','가').then(function(f){if(!f.length&&window.__fontsAlt)__fontsAlt()},function(){window.__fontsAlt&&__fontsAlt()})</script>")
page_path.write_text(page[:link.start()] + new + page[link.end():], encoding='utf-8')
print('games/snow-tree-town/index.html: 공용 글꼴 줄을 전용 글꼴로 바꿨어요')
