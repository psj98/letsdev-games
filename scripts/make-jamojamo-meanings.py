"""자모자모 정답 단어의 뜻풀이(projects/jamojamo/meanings.tsv)를 만들어요.

뜻풀이 출처: 국립국어원 한국어기초사전 (CC BY-SA 2.0 KR)
  https://krdict.korean.go.kr — XML 은 https://github.com/spellcheck-ko/korean-dict-nikl 의 krdict/ 에서 내려받아요.
같은 소리의 단어가 여럿이면 명사 중 쉬운 등급(초급 > 중급 > 고급)을 고르고, 뜻은 앞의 두 개까지 써요.
기초사전에 없거나 잘못 골라지는 단어는 아래 FIX 에 직접 적어요.

정답(answers.txt)을 늘렸으면: python3 scripts/make-jamojamo-meanings.py [사전 폴더]
그다음 python3 scripts/make-jamojamo-words.py 로 words/*.js 에 넣어요.
"""
import glob, io, re, sys, urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(__file__).resolve().parent.parent
cache = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'scripts' / '.dict-cache' / 'krdict'
cache.mkdir(parents=True, exist_ok=True)

# 기초사전에서 고르면 안 되는 뜻이 나오거나, 기초사전에 없는 단어
FIX = {
    '영상': ['영화, 텔레비전 등의 화면에 나타나는 모습.'],            # 기초사전: 映像 (零上 대신)
    '문장': ['서술, 물음, 명령, 감탄 등의 형식을 통하여 하나의 완결된 뜻을 나타내는, 말과 글을 이루는 기본 단위.'],
    '라이트': ['‘조명’을 이르는 말.'],
    '스토리': ['‘이야기’를 이르는 말.'],
    '와플': ['밀가루, 달걀, 설탕, 우유 등을 섞어 반죽한 다음 구워서 만든 서양 과자.'],  # 표준국어대사전 뜻풀이를 줄임
    '타이머': ['운동 경기 등에서 시간을 재는 사람. 또는 그런 기계.'],               # 표준국어대사전
}

i = 1
while True:
    f = cache / f'{i:03}.xml'
    if not f.exists():
        try:
            print('내려받는 중:', f.name)
            urllib.request.urlretrieve(f'https://raw.githubusercontent.com/spellcheck-ko/korean-dict-nikl/master/krdict/{f.name}', f)
        except Exception:
            break
    i += 1

answers = [w.strip() for w in (root / 'projects/jamojamo/answers.txt').read_text(encoding='utf-8').split('\n') if w.strip()]
want = set(answers)
LV = {'초급': 0, '중급': 1, '고급': 2}
found = {}
for f in sorted(glob.glob(str(cache / '*.xml'))):
    # 번역문 몇 곳에 XML 에서 쓸 수 없는 글자가 섞여 있어서 지우고 읽어요
    text = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]', '', Path(f).read_text(encoding='utf-8', errors='replace'))
    for _, el in ET.iterparse(io.BytesIO(text.encode())):
        if el.tag != 'LexicalEntry':
            continue
        feats = {x.get('att'): x.get('val') for x in el.findall('feat')}
        lemma = el.find('Lemma/feat[@att="writtenForm"]')
        w = lemma.get('val') if lemma is not None else None
        if w in want and feats.get('partOfSpeech') == '명사' and feats.get('lexicalUnit') == '단어':
            senses = [d.get('val').strip() for s in el.findall('Sense') if (d := s.find('feat[@att="definition"]')) is not None]
            senses = [s for s in senses if not s.startswith('→')]
            if senses:
                found.setdefault(w, []).append((LV.get(feats.get('vocabularyLevel'), 3), int(feats.get('homonym_number') or 0), senses))
        el.clear()

rows, missing = [], []
for w in answers:
    if w in FIX:
        m = FIX[w]
    elif w in found:
        m = sorted(found[w], key=lambda x: (x[0], x[1]))[0][2][:2]
    else:
        missing.append(w); continue
    rows.append(w + '\t' + '\t'.join(s.replace('\t', ' ') for s in m))
if missing:
    sys.exit(f'뜻풀이를 찾지 못했어요. FIX 에 적어 주세요: {missing}')
out = root / 'projects/jamojamo/meanings.tsv'
out.write_text('\n'.join(rows) + '\n', encoding='utf-8')
print(f'뜻풀이 {len(rows)}개 → {out.relative_to(root)}')
