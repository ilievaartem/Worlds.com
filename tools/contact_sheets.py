"""Produce numbered, labelled QA sheets from actual browser screenshots."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

directory = Path('artifacts/world-audit')
report = json.loads((directory / 'results.json').read_text())
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
except OSError:
    font = ImageFont.load_default(size=13)
rows = report['results']
for start in range(0, len(rows), 30):
    sheet = Image.new('RGB', (1600, 6 * 250), '#11151c')
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(rows[start:start + 30]):
        x, y = index % 5 * 320, index // 5 * 250
        with Image.open(directory / row['image']) as image:
            image = image.convert('RGB').resize((320, 210))
            sheet.paste(image, (x, y))
        label = f"{start + index + 1}. {row['id']}"
        draw.text((x + 5, y + 214), label[:43], fill='white', font=font)
        draw.text((x + 5, y + 232), str(row['defaultRoom'])[:43], fill='#8fd5d0', font=font)
    sheet.save(directory / f'sheet-{start // 30 + 1:02}.jpg', quality=85)
print(f'{len(rows)} screenshots, {(len(rows) + 29) // 30} contact sheets')
