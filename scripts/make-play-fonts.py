"""게임 불러오는 화면(play.html, g/<게임id>/)용 작은 글꼴을 만들어요.

불러오는 화면은 게임 이름·'불러오는 중'·조작법 몇 줄만 보여 주는데, 사이트 공용 글꼴(fonts/fonts.css)을 쓰면
주아·프리텐다드 조각을 8개쯤(약 200 KB) 받아요. 그래서 이 화면에 나올 글자만 담은 파일 두 개를 만들어요.

- fonts/play-title.woff2 — 주아에서 줄인 판 (화면 글씨 대부분)
- fonts/play-body.woff2 — 프리텐다드에서 줄인 판, 보통 굵기 하나 (조작법 한 줄). 이름은 OFL 예약 이름 때문에 'Play Body'

담는 글자: play.html 에 적힌 글자 + games.js 의 사이트 이름·게임 이름·조작법 + 영문·숫자·문장 부호.
빠진 글자는 사이트 공용 글꼴로 이어서 보여 줘서 깨지지 않아요.
games.js 나 play.html 을 고치면 다시 실행해요. (GitHub Actions '게임 페이지 만들기'가 자동으로도 해요.)

실행: python3 scripts/make-play-fonts.py   (pip install fonttools brotli 가 필요해요)
"""
import re, sys
sys.dont_write_bytecode = True
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fontsubset import root, build, jua, pretendard, licenses, BASE, keep

play = (root / 'play.html').read_text()
games = (root / 'games.js').read_text()
shown = re.findall(r"\b(?:name|title|controls|tagline)\s*:\s*'([^']*)'", games)  # 불러오는 화면에 나올 수 있는 값
# 주석·메타 태그처럼 화면에 안 나오는 글은 빼요
visible = re.sub(r'<!--.*?-->|/\*.*?\*/|(?<![:\'"])//[^\n]*|<meta[^>]*>|<title>.*?</title>', '', play, flags=re.S)
chars = {c for c in BASE if not '\u3131' <= c <= '\u3163'} | keep(visible) | keep(''.join(shown))  # 자모는 이 화면에 안 나와요

build(jua(), chars, root / 'fonts' / 'play-title.woff2', family='Play Title')
build(pretendard(), chars, root / 'fonts' / 'play-body.woff2', {"wght": 400}, 'Play Body')
licenses(root / 'fonts')
