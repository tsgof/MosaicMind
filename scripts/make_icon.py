from pathlib import Path
from PIL import Image, ImageDraw

size = 1024
image = Image.new("RGBA", (size, size), "#121416")
draw = ImageDraw.Draw(image)
tiles = [
    ((239, 245, 472, 478), "#5bc0a5"),
    ((515, 213, 748, 446), "#72cdb2"),
    ((270, 535, 503, 768), "#91dcc3"),
    ((546, 505, 779, 738), "#3b8575"),
]
for bounds, color in tiles:
    draw.rounded_rectangle(bounds, radius=34, fill=color)

output = Path(__file__).resolve().parents[1] / "assets" / "icon-source.png"
output.parent.mkdir(exist_ok=True)
image.save(output)
print(output)
