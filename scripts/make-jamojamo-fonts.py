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
import io, re, sys, tarfile, urllib.request
from pathlib import Path

root = Path(__file__).resolve().parent.parent
cache = root / 'scripts' / '.font-cache'
out = root / 'games' / 'jamojamo' / 'fonts'
JUA_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/jua/Jua-Regular.ttf'
PT_URL = 'https://registry.npmjs.org/pretendard/-/pretendard-1.3.9.tgz'
PT_MEMBER = 'package/dist/public/variable/PretendardVariable.ttf'

try:
    from fontTools import subset
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
except ImportError:
    sys.exit('fonttools 가 없어요: pip install fonttools brotli')


def source(name, url, member=None):
    path = cache / name
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        print('내려받는 중:', name)
        data = urllib.request.urlopen(url).read()
        if member:
            data = tarfile.open(fileobj=io.BytesIO(data)).extractfile(member).read()
        path.write_bytes(data)
    return path


page = (root / 'games' / 'jamojamo' / 'index.html').read_text()
words = (root / 'projects' / 'jamojamo' / 'answers.txt').read_text()
means = (root / 'projects' / 'jamojamo' / 'meanings.tsv').read_text()
base = {chr(c) for c in range(0x20, 0x7F)} | {chr(c) for c in range(0x3131, 0x3164)} | set('·…—–‹›→←⋮≡☰“”‘’「」『』《》〈〉○×')
keep = lambda s: {c for c in s if c >= ' ' and c != '﻿'}
# 주아는 제목·버튼에만 써요. 정답 단어(결과 창의 큰 글씨)는 사이트 공용 주아 조각에서 필요할 때만 받아요
jua_chars = base | keep(''.join(re.findall(r'class="[^"]*\bjua\b[^"]*"[^>]*>([^<]*)<', page))) | keep('번 만에 맞혔어요! 아쉽게 못 맞혔어요 년% 입력')
pt_chars = base | keep(page) | keep(words) | keep(means)


def rename(font, family):
    # 프리텐다드는 OFL 의 '예약 글꼴 이름'이 있어서, 고친(글자를 줄인) 판은 다른 이름을 써야 해요
    ps = family.replace(' ', '')
    for rec in font['name'].names:
        if rec.nameID in (1, 4, 16, 18, 21):
            rec.string = family
        elif rec.nameID in (3, 6, 20, 25):
            rec.string = ps if rec.nameID != 3 else ps + '-subset'
    if 'fvar' in font:
        for inst in font['fvar'].instances:
            if inst.postscriptNameID != 0xFFFF:
                font['name'].removeNames(nameID=inst.postscriptNameID)
                inst.postscriptNameID = 0xFFFF


def build(src, chars, dest, axis=None, family=None):
    font = TTFont(src)
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    s = subset.Subsetter(opts)
    s.populate(text=''.join(sorted(chars)))
    s.subset(font)
    if axis:  # 굵기 범위를 화면에서 쓰는 만큼만 남겨요
        font = instancer.instantiateVariableFont(font, axis)
    if family:
        rename(font, family)
    out.mkdir(parents=True, exist_ok=True)
    font.flavor = 'woff2'
    font.save(dest)
    print(f'{dest.relative_to(root)}: 글자 {len(chars)}개, {dest.stat().st_size // 1024} KB')


build(source('Jua-Regular.ttf', JUA_URL), jua_chars, out / 'title.woff2', family='Jamo Title')
build(source('PretendardVariable.ttf', PT_URL, PT_MEMBER), pt_chars, out / 'body.woff2', {"wght": (400, 700)}, 'Jamo Body')
for lic in ('OFL-Jua.txt', 'OFL-Pretendard.txt'):  # 글꼴과 함께 라이선스도 둬요
    (out / lic).write_text((root / 'fonts' / lic).read_text())
