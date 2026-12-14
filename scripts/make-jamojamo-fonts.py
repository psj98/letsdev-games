"""자모자모 전용 글꼴(games/jamojamo/fonts/)을 만들어요.

사이트 공용 글꼴(fonts/fonts.css)은 글자 범위마다 조각 파일을 따로 받아서, 자모자모 한 판에
주아·프리텐다드 조각을 수십 개(400 KB 넘게) 받게 돼요. 그래서 자모자모 화면에 나올 수 있는 글자만
골라 작은 파일 두 개로 만들어요.

담는 글자:
- 프리텐다드(본문): 두 파일로 나눠요
  body.woff2       — games/jamojamo/index.html 에 적힌 글자(화면 문구). 처음에 바로 받아요
  body-extra.woff2 — 정답 단어(answers.txt)·뜻풀이(meanings.tsv)에만 나오는 글자.
                     unicode-range 로 그 글자가 화면에 처음 나올 때(결과 창 등)에만 받아요
  @font-face 네 개는 모두 index.html 의 /* fonts:start */ ~ /* fonts:end */ 사이에 이 스크립트가 적어요
- 주아(제목·버튼): 두 파일로 나눠요
  title.woff2       — class="jua" 인 곳에 적힌 글자와 결과 제목 문구
  title-extra-1~6.woff2 — 정답 단어(결과 창·잔디 기록의 큰 글씨)에만 나오는 글자를 코드 순으로 6조각.
                          단어 하나는 2~3글자라 그 글자가 든 조각만 받아요
- 둘 다: 한글 자모(ㄱ~ㅣ), 영문·숫자·기본 문장 부호

화면 문구나 정답·뜻풀이를 고치면 다시 실행해요. (make-jamojamo-words.py 가 끝에 자동으로 불러요.)
빠진 글자가 있으면 기기 기본 글꼴로 보여요.

실행: python3 scripts/make-jamojamo-fonts.py   (pip install fonttools brotli 가 필요해요)
원본 글꼴은 scripts/.font-cache/ 에 내려받아 둬요.
"""
import re, sys
sys.dont_write_bytecode = True
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fontsubset import root, build, jua, pretendard, licenses, BASE as base, keep

out = root / 'games' / 'jamojamo' / 'fonts'
page = (root / 'games' / 'jamojamo' / 'index.html').read_text()
words = (root / 'projects' / 'jamojamo' / 'answers.txt').read_text()
means = (root / 'projects' / 'jamojamo' / 'meanings.tsv').read_text()
# 주아는 제목·버튼에만 써요. 정답 단어(결과 창의 큰 글씨)는 사이트 공용 주아 조각에서 필요할 때만 받아요
jua_chars = base | keep(''.join(re.findall(r'class="[^"]*\bjua\b[^"]*"[^>]*>([^<]*)<', page))) | keep('번 만에 맞혔어요! 아쉽게 못 맞혔어요 년% 입력')
core = base | keep(page)
extra = (keep(words) | keep(means)) - core


def ranges(chars):  # 글자 목록을 unicode-range 값으로 (이어진 코드는 묶어서)
    cps, out_ = sorted(map(ord, chars)), []
    for c in cps:
        if out_ and c == out_[-1][1] + 1:
            out_[-1][1] = c
        else:
            out_.append([c, c])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in out_)


def face(file, chars):
    src = f"url(fonts/{file}) format('woff2-variations'),url(fonts/{file}) format('woff2')"
    return (f"@font-face{{font-family:JamoBody;font-style:normal;font-display:swap;font-weight:400 700;"
            f"src:{src};unicode-range:{ranges(chars)}}}")


def tface(file, chars):
    return (f"@font-face{{font-family:JamoTitle;font-style:normal;font-display:swap;font-weight:400;"
            f"src:url(fonts/{file}) format('woff2');unicode-range:{ranges(chars)}}}")


jua_extra = keep(words) - jua_chars


build(jua(), jua_chars, out / 'title.woff2', family='Jamo Title')
SLICES = 6
order = sorted(jua_extra)
slices = [set(order[i * len(order) // SLICES:(i + 1) * len(order) // SLICES]) for i in range(SLICES)]
for i, part in enumerate(slices, 1):
    build(jua(), part, out / f'title-extra-{i}.woff2', family='Jamo Title')
for old in out.glob('title-extra*.woff2'):  # 조각 수를 바꿨을 때 남은 옛 파일 지우기
    if old.name not in {f'title-extra-{i}.woff2' for i in range(1, SLICES + 1)}:
        old.unlink()
build(pretendard(), core, out / 'body.woff2', {"wght": (400, 700)}, 'Jamo Body')
build(pretendard(), extra, out / 'body-extra.woff2', {"wght": (400, 700)}, 'Jamo Body')

# index.html 에 @font-face 를 적어요 (본문 글꼴 두 개)
start, end = '/* fonts:start */', '/* fonts:end */'
a, b = page.index(start) + len(start), page.index(end)
rules = ''.join('\n' + r for r in (face('body.woff2', core), face('body-extra.woff2', extra),
                                    tface('title.woff2', jua_chars),
                                    *(tface(f'title-extra-{i}.woff2', part) for i, part in enumerate(slices, 1)))) + '\n'
if page[a:b] != rules:
    (root / 'games' / 'jamojamo' / 'index.html').write_text(page[:a] + rules + page[b:])
    print('games/jamojamo/index.html: @font-face 를 다시 적었어요')
licenses(out)
