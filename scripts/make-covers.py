"""games/<게임id>/cover.jpg 로 WebP 표지를 만들어요.

- cover-640.webp : 휴대폰 화면과 작은 카드용 (640x400)
- cover.webp     : 넓은 화면의 큰 추천 게임용 (원본 크기)
cover.jpg 는 링크 공유 미리보기용으로 그대로 둬요 (카톡 등은 WebP 미리보기를 못 띄우는 경우가 있어요).

실행: python3 scripts/make-covers.py   (Pillow 필요: pip install pillow)
"""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
for jpg in sorted(root.glob('games/*/cover.jpg')):
    im = Image.open(jpg).convert('RGB')
    im.save(jpg.with_name('cover.webp'), 'WEBP', quality=78, method=6)
    w = 640
    small = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    small.save(jpg.with_name('cover-640.webp'), 'WEBP', quality=78, method=6)
    print(jpg.parent.name, im.size, '->', jpg.with_name('cover.webp').stat().st_size // 1024, 'KB,', jpg.with_name('cover-640.webp').stat().st_size // 1024, 'KB')
