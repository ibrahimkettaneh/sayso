"""Generate printable, internally linked copies of the two bundled vocabularies."""
import argparse
import json
import re
import subprocess
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape, letter
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = landscape(letter)
MARGIN = 24
INK = colors.HexColor("#17251e")
FONT, BOLD = "Helvetica", "Helvetica-Bold"


def grid_buttons(board):
    by_id = {button["id"]: button for button in board["buttons"]}
    return [[by_id[key] if key is not None and key in by_id else None for key in row]
            for row in board["grid"]["order"]]


def page_order(vocabulary):
    """Number by the fewest folder turns from Home, with grid order breaking ties."""
    pages = [vocabulary["rootBoard"]]
    seen = set(pages)
    for board_id in pages:
        for row in grid_buttons(vocabulary["boards"][board_id]):
            for button in row:
                target = button and button.get("load_board", {}).get("id")
                if target and target not in seen:
                    seen.add(target)
                    pages.append(target)
    if seen != vocabulary["boards"].keys():
        raise ValueError(f"Unreachable pages in {vocabulary['name']}")
    return pages


def color(value, default):
    value = value or default
    if re.fullmatch(r"#[a-fA-F0-9]{3}", value):
        value = "#" + "".join(c * 2 for c in value[1:])
    return colors.toColor(value)


def label_lines(label, width, size):
    lines = []
    current = ""
    for word in label.split():
        candidate = (current + " " + word).strip()
        if current and pdfmetrics.stringWidth(candidate, BOLD, size) > width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def fit_label(label, width, height):
    for size in range(18, 4, -1):
        lines = label_lines(label, width, size)
        if len(lines) * size * 1.12 <= height and all(
            pdfmetrics.stringWidth(line, BOLD, size) <= width for line in lines
        ):
            return size, lines
    raise ValueError(f"Label cannot fit: {label}")


def pill(canvas, x, y, w, h, caption, size):
    canvas.setFillColor(colors.white)
    canvas.setStrokeColor(INK)
    canvas.roundRect(x, y, w, h, 4, fill=1, stroke=1)
    canvas.setFillColor(INK)
    canvas.setFont(BOLD, size)
    canvas.drawCentredString(x + w / 2, y + (h - size) / 2 + 1, caption)


def tile(canvas, button, bounds, numbers):
    x, y, w, h = bounds
    canvas.setStrokeColor(color(button.get("border_color"), "#515753"))
    bg = color(button.get("background_color"), "white")
    canvas.setFillColor(bg)
    canvas.setLineWidth(1.3)
    if button.get("load_board", {}).get("id"):
        canvas.rect(x, y, w, h, fill=1, stroke=1)
    else:
        canvas.roundRect(x, y, w, h, 5, fill=1, stroke=1)
    label = button["label"]
    picture = button.get("image_id")
    size, lines = fit_label(label, w - 7, h * .46 if picture else h - 21)
    text_height = size * 1.12 * len(lines)
    base = y + 5 if picture else y + (h - text_height) / 2
    if picture:
        canvas.drawImage(str(ROOT / "assets/symbols" / (picture + ".png")), x + 4,
                         y + text_height + 9, width=w - 8, height=h - text_height - 12,
                         preserveAspectRatio=True, anchor="c", mask="auto")
    # Match the board palette while keeping labels legible on dark cells.
    def linear(v):
        return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    luminance = sum(k * linear(v) for k, v in zip((.2126, .7152, .0722), bg.rgb()))
    canvas.setFillColor(colors.black if luminance > .179 else colors.white)
    canvas.setFont(BOLD, size)
    for i, line in enumerate(reversed(lines)):
        canvas.drawCentredString(x + w / 2, base + size * .15 + i * size * 1.12, line)
    target = button.get("load_board", {}).get("id")
    if target:
        cap = f"p. {numbers[target]}"
        pw = pdfmetrics.stringWidth(cap, BOLD, 9) + 8
        pill(canvas, x + w - pw - 2, y + h - 16, pw, 14, cap, 9)
        canvas.linkRect("", target, (x, y, x + w, y + h), thickness=0)


def add_board(canvas, vocabulary, board_id, numbers, replies):
    board = vocabulary["boards"][board_id]
    name = re.sub(r"^(?:CommuniKate |Vocal Flair 40 - )", "", board["name"])
    home = vocabulary["rootBoard"]
    if board_id == home:
        name = "Home"
    canvas.bookmarkPage(board_id)
    canvas.addOutlineEntry(f"{numbers[board_id]}. {name}", board_id, 0)
    canvas.setFillColor(INK)
    canvas.setFont(BOLD, 21)
    canvas.drawString(MARGIN, HEIGHT - 35, name)
    canvas.setFont(FONT, 11)
    canvas.drawRightString(WIDTH - 115, HEIGHT - 32, vocabulary["name"])
    pill(canvas, WIDTH - 102, HEIGHT - 43, 78, 26, "Home  ·  p. 1", 10)
    canvas.linkRect("", home, (WIDTH - 102, HEIGHT - 43, WIDTH - 24, HEIGHT - 17), thickness=0)
    usable = WIDTH - 2 * MARGIN
    for i, reply in enumerate(replies):
        w = usable / len(replies)
        x, y = MARGIN + i*w, HEIGHT-78
        canvas.setStrokeColor(INK)
        canvas.setFillColor(color(reply["bg"], "white"))
        canvas.roundRect(x+1, y, w-2, 26, 6, fill=1)
        canvas.setFont(BOLD, 14)
        canvas.setFillColor(INK)
        canvas.drawCentredString(x+w/2, y+8, reply["label"])
    top, bottom = HEIGHT-88, 35
    rows = grid_buttons(board)
    cellh = (top-bottom) / len(rows)
    for i, row in enumerate(rows):
        cellw = usable / len(row)
        for j, button in enumerate(row):
            if button:
                tile(canvas, button, (MARGIN+j*cellw+1.5, top-(i+1)*cellh+1.5,
                                      cellw-3, cellh-3), numbers)
    canvas.setFillColor(INK)
    canvas.setFont(FONT, 10)
    canvas.drawString(MARGIN, 17, "Point to your words. A numbered tile opens that page.")
    canvas.setFont(BOLD, 11)
    canvas.drawRightString(WIDTH-MARGIN, 17, f"Page {numbers[board_id]}")
    canvas.showPage()


def add_credits(canvas, vocabulary, key):
    raw = (ROOT / "assets/symbols/CREDITS.md").read_text()
    text = raw.split(f"## {key}: ", 1)[1].split("\n## ", 1)[0]
    byline = next(line for line in text.splitlines() if line.startswith("Boards:"))
    authors = [line[2:] for line in text.splitlines() if line.startswith("- ")]
    # Keep every bundled credit in the file when it travels separately from the app.
    per_column = 37
    n = 3 * per_column
    for start in range(0, len(authors), n):
        canvas.setFillColor(INK)
        canvas.setFont(BOLD, 19)
        canvas.drawString(MARGIN, HEIGHT-38, f"{vocabulary['name']}  ·  Credits")
        canvas.setFont(FONT, 10)
        canvas.drawString(MARGIN, HEIGHT-58, byline)
        canvas.drawString(MARGIN, HEIGHT-76, "Print adaptation of the bundled boards. Symbol creators and source licence names follow. For non-commercial use.")
        if start == 0:
            canvas.bookmarkPage("credits")
            canvas.addOutlineEntry("Vocabulary and symbol credits", "credits", 0)
        for i, author in enumerate(authors[start:start+n]):
            x = MARGIN + (i//per_column)*(WIDTH-2*MARGIN)/3
            y = HEIGHT-100 - (i%per_column)*12.8
            width = (WIDTH-2*MARGIN)/3-8
            fontsize = min(9, 9*width/max(1, pdfmetrics.stringWidth(author, FONT, 9)))
            canvas.setFont(FONT, fontsize)
            canvas.drawString(x, y, author)
        canvas.showPage()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Destination directory")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    js = """const {sets} = require('./shared/data'); const {QUICK_SLOTS} = require('./shared/quick-replies');
            process.stdout.write(JSON.stringify({sets, replies: QUICK_SLOTS}));"""
    data = json.loads(subprocess.check_output(["node", "--import", "tsx", "-e", js], cwd=ROOT))
    for key, vocabulary in data["sets"].items():
        pages = page_order(vocabulary)
        numbers = {board: i+1 for i, board in enumerate(pages)}
        output = args.output / f"{key}-communication-book.pdf"
        canvas = Canvas(str(output), pagesize=(WIDTH, HEIGHT), pageCompression=1, invariant=1)
        canvas.setTitle(f"Sayso · {vocabulary['name']} communication book")
        canvas.setAuthor("Sayso · credits included in the book")
        for board in pages:
            add_board(canvas, vocabulary, board, numbers, data["replies"])
        add_credits(canvas, vocabulary, key)
        canvas.save()
        print(f"{output}: {len(pages)} vocabulary pages")


if __name__ == "__main__":
    main()
