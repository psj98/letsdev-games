"""자모자모 단어 파일(games/jamojamo/words.js 정답·뜻풀이, games/jamojamo/valid.js 입력 허용 단어)을 만들어요.

- 입력 허용 단어: 국립국어원 표준국어대사전 표제어 목록 중 자모(키보드 글쇠) 6개짜리 단어
  (출처: https://github.com/acidsound/korean_wordlist — 표준국어대사전 표제어를 모은 목록)
  옛말로만 실린 단어는 빼요.
- 정답 단어: projects/jamojamo/answers.txt (한 줄 = 하루, 첫 줄이 1번 문제). 순서를 바꾸면 지난 문제가 바뀌니
  새 단어는 끝에만 덧붙여 주세요. 모든 정답은 위 사전에 있어야 해요 (없으면 멈춰요).
- 정답 뜻풀이: projects/jamojamo/meanings.tsv (scripts/make-jamojamo-meanings.py 가 만들어요). 정답마다 하나씩 있어야 해요.

실행: python3 scripts/make-jamojamo-words.py [사전 폴더]
      사전 폴더에 wordslistUnique.txt, korean_dictionary1.json, korean_dictionary2.json 이 없으면 내려받아요.
"""
import ast, json, sys, urllib.request
from pathlib import Path

root = Path(__file__).resolve().parent.parent
cache = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'scripts' / '.dict-cache'
cache.mkdir(parents=True, exist_ok=True)
BASE = 'https://raw.githubusercontent.com/acidsound/korean_wordlist/master/'
FILES = {'wordslistUnique.txt': 'wordslistUnique.txt', 'korean_dictionary1.json': 'd1.json', 'korean_dictionary2.json': 'd2.json'}

def get(name):
    for cand in (cache / name, cache / FILES[name]):
        if cand.exists():
            return cand
    print('내려받는 중:', name)
    urllib.request.urlretrieve(BASE + name, cache / name)
    return cache / name

CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
JUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅗㅏ','ㅗㅐ','ㅗㅣ','ㅛ','ㅜ','ㅜㅓ','ㅜㅔ','ㅜㅣ','ㅠ','ㅡ','ㅡㅣ','ㅣ']
JONG = ['','ㄱ','ㄲ','ㄱㅅ','ㄴ','ㄴㅈ','ㄴㅎ','ㄷ','ㄹ','ㄹㄱ','ㄹㅁ','ㄹㅂ','ㄹㅅ','ㄹㅌ','ㄹㅍ','ㄹㅎ','ㅁ','ㅂ','ㅂㅅ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ']

def keys(w):
    out = ''
    for ch in w:
        c = ord(ch) - 0xAC00
        if not 0 <= c < 11172:
            return None
        out += CHO[c // 588] + JUNG[(c % 588) // 28] + JONG[c % 28]
    return out

# 표제어별 뜻풀이를 모아 옛말로만 실린 단어를 걸러요
raws = {}
for name in ('korean_dictionary1.json', 'korean_dictionary2.json'):
    for line in get(name).open(encoding='utf-8'):
        line = line.strip()
        if line:
            o = ast.literal_eval(line)
            raws.setdefault(o['word'], []).append(o['raw'])
heads = set(get('wordslistUnique.txt').read_text(encoding='utf-8').split()) | set(raws)
valid = sorted(w for w in heads
               if (k := keys(w)) and len(k) == 6
               and not (w in raws and all('옛말' in r for r in raws[w])))

answers = [w.strip() for w in (root / 'projects/jamojamo/answers.txt').read_text(encoding='utf-8').split('\n') if w.strip()]
vs = set(valid)
bad = [w for w in answers if w not in vs]
dup = {w for w in answers if answers.count(w) > 1}
if bad or dup:
    sys.exit(f'정답 목록 문제 — 사전에 없거나 자모 6개가 아님: {bad}, 중복: {sorted(dup)}')

# 첫 글자가 같은 단어끼리 묶어 첫 글자를 한 번만 적어요 (파일이 거의 절반으로 줄어요)
# 한 줄 = 첫 글자 + 나머지 글자들 이어 붙임. 예: 2음절 '가각간…' = 가가, 가각, 가간…
def group(words):
    out, prev = [], None
    for w in sorted(words):
        if w[0] != prev:
            out.append(w[0]); prev = w[0]
        out[-1] += w[1:]
    return '\n'.join(out)
w2 = group(w for w in valid if len(w) == 2)
w3 = group(w for w in valid if len(w) == 3)
meanings = {}
for line in (root / 'projects/jamojamo/meanings.tsv').read_text(encoding='utf-8').split('\n'):
    if line.strip():
        w, *m = line.split('\t')
        meanings[w] = m
nomean = [w for w in answers if not meanings.get(w)]
if nomean:
    sys.exit(f'뜻풀이가 없어요 (python3 scripts/make-jamojamo-meanings.py 를 먼저 실행해 주세요): {nomean}')
# 정답과 뜻풀이는 소스를 열어 봐도 바로 보이지 않게 살짝 감춰 둬요 (뒤집고 글자마다 코드 값을 1 올려요.
# base64 보다 압축이 잘 돼서 파일이 작아요)
# 한 줄 = 하루: 단어<TAB>뜻1<TAB>뜻2
payload = '\n'.join('\t'.join([w] + meanings[w]) for w in answers)
enc = ''.join(chr(ord(c) + 1) for c in payload[::-1])
assert not any(0xD800 <= ord(c) <= 0xDFFF for c in enc), '뜻풀이에 감출 수 없는 글자(U+D7FF 등)가 있어요'
# 두 파일로 나눠요: 정답·뜻풀이(words.js, 작아요)는 화면을 그리기 전에, 입력 허용 단어(valid.js, 커요)는 뒤에서 받아요
head = '// 자동 생성 파일이에요. 고치려면 projects/jamojamo/answers.txt 를 고친 뒤 python3 scripts/make-jamojamo-words.py 를 실행해요.\n'
files = {
    'words.js': head + '// 정답과 뜻풀이 (한 줄 = 하루, 살짝 감춰 둠)\n'
                f'window.JAMO_WORDS = {{ a: {json.dumps(enc, ensure_ascii=False)} }};\n',
    'valid.js': head + '// 입력 허용 단어: 표준국어대사전 표제어 중 자모 6개짜리. 한 줄에 첫 글자가 같은 단어를 묶어 첫 글자 + 나머지 글자들로 적어요\n'
                f'window.JAMO_VALID = {{ w2: {json.dumps(w2, ensure_ascii=False)}, w3: {json.dumps(w3, ensure_ascii=False)} }};\n',
}
for name, js in files.items():
    out = root / 'games/jamojamo' / name
    out.write_text(js, encoding='utf-8')
    print(f'{out.relative_to(root)} ({out.stat().st_size // 1024} KB)')
print(f'입력 허용 {len(valid)}개, 정답 {len(answers)}개')

# 정답·뜻풀이가 바뀌었을 수 있으니 자모자모 전용 글꼴도 다시 만들어요 (fonttools 가 없으면 건너뛰어요)
import subprocess
r = subprocess.run([sys.executable, str(root / 'scripts' / 'make-jamojamo-fonts.py')])
if r.returncode:
    print('글꼴은 다시 만들지 못했어요. pip install fonttools brotli 후 python3 scripts/make-jamojamo-fonts.py 를 실행해 주세요.')
