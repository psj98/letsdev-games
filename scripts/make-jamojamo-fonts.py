"""자모자모 전용 글꼴(games/jamojamo/fonts/)을 만들어요.

사이트 공용 글꼴(fonts/fonts.css)은 글자 범위마다 조각 파일을 따로 받아서, 자모자모 한 판에
주아·프리텐다드 조각을 수십 개(400 KB 넘게) 받게 돼요. 그래서 자모자모 화면에 나올 수 있는 글자만
골라 작은 파일 두 개로 만들어요.

담는 글자:
- 프리텐다드(본문): games/jamojamo/index.html 에 적힌 모든 글자, 정답 단어(answers.txt), 뜻풀이(meanings.tsv)
- 주아(제목·버튼): class="jua" 인 곳에 적힌 글자와 결과 제목 문구만
  정답 단어처럼 여기 없는 글자는 사이트 공용 글꼴 조각에서 그 글자가 나올 때만 받아요.
- 둘 다: 한글 자모(ㄱ~ㅣ), 영문·숫자·기본 문장 부호

화면 문구나 정답·뜻풀이를 고치면 다시 실행해요. (make-jamojamo-words.py 가 끝에 자동으로 불러요.)
빠진 글자가 있어도 사이트 공용 글꼴 조각으로 이어서 보여 줘서 깨지지 않아요.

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
pt_chars = base | keep(page) | keep(words) | keep(means)

build(jua(), jua_chars, out / 'title.woff2', family='Jamo Title')
build(pretendard(), pt_chars, out / 'body.woff2', {"wght": (400, 700)}, 'Jamo Body')
licenses(out)
