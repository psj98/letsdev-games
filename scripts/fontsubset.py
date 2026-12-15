"""글꼴에서 필요한 글자만 남긴 작은 woff2 를 만드는 공용 코드예요.
make-jamojamo-fonts.py, make-site-fonts.py 가 불러 써요. 원본 글꼴은 scripts/.font-cache/ 에 내려받아 둬요.
"""
import io, sys, tarfile, urllib.request
from pathlib import Path

root = Path(__file__).resolve().parent.parent
cache = root / 'scripts' / '.font-cache'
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
    """src 글꼴에서 chars 글자만 남겨 dest(woff2)로 저장해요. axis 를 주면 굵기 범위를 줄이고, family 를 주면 글꼴 이름을 바꿔요."""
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
    dest.parent.mkdir(parents=True, exist_ok=True)
    font.flavor = 'woff2'
    font.recalcTimestamp = False  # 같은 글자면 늘 같은 파일이 나오게 (만든 시각을 새로 적지 않아요)
    font.save(dest)
    print(f'{dest.relative_to(root)}: 글자 {len(chars)}개, {dest.stat().st_size // 1024} KB')




BASE = {chr(c) for c in range(0x20, 0x7F)} | {chr(c) for c in range(0x3131, 0x3164)} | set('·…—–‹›→←⋮≡☰“”‘’「」『』《》〈〉○×')
keep = lambda s: {c for c in s if c >= ' ' and c != '\ufeff'}
jua = lambda: source('Jua-Regular.ttf', JUA_URL)
pretendard = lambda: source('PretendardVariable.ttf', PT_URL, PT_MEMBER)


def licenses(folder):  # 글꼴과 함께 라이선스도 둬요
    for lic in ('OFL-Jua.txt', 'OFL-Pretendard.txt'):
        (folder / lic).write_text((root / 'fonts' / lic).read_text())


def ranges(chars):  # 글자 목록을 unicode-range 값으로 (이어진 코드는 묶어서)
    cps, parts = sorted(map(ord, chars)), []
    for c in cps:
        if parts and c == parts[-1][1] + 1:
            parts[-1][1] = c
        else:
            parts.append([c, c])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in parts)
