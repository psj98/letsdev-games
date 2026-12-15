"""자모자모 전용 글꼴(games/jamojamo/fonts/)을 만들어요.

사이트 공용 글꼴(fonts/fonts.css)은 글자 범위마다 조각 파일을 따로 받아서, 자모자모 한 판에
주아·프리텐다드 조각을 수십 개(400 KB 넘게) 받게 돼요. 그래서 자모자모 화면에 나올 수 있는 글자만
골라 작은 파일 두 개로 만들어요.

화면 전체를 주아 하나로 그려요(제목·버튼·메뉴·뜻풀이 모두).
- title.woff2           — 화면 문구에 나오는 주아 글자. 처음에 바로 받아요
- title-extra-1~6.woff2 — 정답·뜻풀이에만 나오는 주아 글자를 코드 순으로 6조각. 그 글자가 나올 때(결과 창)만 받아요
- body.woff2            — 주아에 없는 글자(문장 부호 몇 개 등)만 프리텐다드에서. 그 글자가 나올 때만 받아요
@font-face 는 모두 index.html 의 /* fonts:start */ ~ /* fonts:end */ 사이에 이 스크립트가 적어요.
빠진 글자가 있으면 기기 기본 글꼴로 보여요.

화면 문구나 정답·뜻풀이를 고치면 다시 실행해요. (make-jamojamo-words.py 가 끝에 자동으로 불러요.)

실행: python3 scripts/make-jamojamo-fonts.py   (pip install fonttools brotli 가 필요해요)
원본 글꼴은 scripts/.font-cache/ 에 내려받아 둬요.
"""
import re, sys
sys.dont_write_bytecode = True
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fontsubset import root, build, jua, pretendard, licenses, BASE as base, keep, ranges, TTFont

out = root / 'games' / 'jamojamo' / 'fonts'
page = (root / 'games' / 'jamojamo' / 'index.html').read_text()
words = (root / 'projects' / 'jamojamo' / 'answers.txt').read_text()
means = (root / 'projects' / 'jamojamo' / 'meanings.tsv').read_text()
# 화면 전체를 주아 하나로 그려요. 프리텐다드는 주아에 없는 글자(문장 부호 몇 개 등)만 채워요
core = base | keep(page)                         # 화면 문구: 처음에 바로 받아요
extra = (keep(words) | keep(means)) - core      # 정답·뜻풀이에만 나오는 글자: 나올 때만 받아요
jcmap = set(map(chr, TTFont(jua()).getBestCmap()))


def face(family, file, chars, variable=False):
    src = (f"url(fonts/{file}) format('woff2-variations'),url(fonts/{file}) format('woff2')" if variable
           else f"url(fonts/{file}) format('woff2')")
    weight = '400 700' if variable else '400'
    return (f"@font-face{{font-family:{family};font-style:normal;font-display:swap;font-weight:{weight};"
            f"src:{src};unicode-range:{ranges(chars)}}}")


title_core = core & jcmap
build(jua(), title_core, out / 'title.woff2', family='Jamo Title')
SLICES = 6
order = sorted(extra & jcmap)
slices = [set(order[i * len(order) // SLICES:(i + 1) * len(order) // SLICES]) for i in range(SLICES)]
for i, part in enumerate(slices, 1):
    build(jua(), part, out / f'title-extra-{i}.woff2', family='Jamo Title')
body = {c for c in (core | extra) - jcmap if c.strip()}
build(pretendard(), body, out / 'body.woff2', {"wght": (400, 700)}, 'Jamo Body')
for old in out.glob('*.woff2'):  # 조각 수를 바꿨거나 안 쓰게 된 옛 파일 지우기
    if old.name not in {'title.woff2', 'body.woff2'} | {f'title-extra-{i}.woff2' for i in range(1, SLICES + 1)}:
        old.unlink()

# index.html 에 @font-face 를 적어요
start, end = '/* fonts:start */', '/* fonts:end */'
a, b = page.index(start) + len(start), page.index(end)
rules = ''.join('\n' + r for r in (face('JamoTitle', 'title.woff2', title_core),
                                    *(face('JamoTitle', f'title-extra-{i}.woff2', part) for i, part in enumerate(slices, 1)),
                                    face('JamoBody', 'body.woff2', body, variable=True))) + '\n'
if page[a:b] != rules:
    (root / 'games' / 'jamojamo' / 'index.html').write_text(page[:a] + rules + page[b:])
    print('games/jamojamo/index.html: @font-face 를 다시 적었어요')
licenses(out)
