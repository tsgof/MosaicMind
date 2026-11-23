"""Inspect the actual published PDF using PyMuPDF (separate QA tool, not shipped)."""
import json
import sys
from pathlib import Path
import fitz

pdf = Path(sys.argv[1]).resolve(strict=True)
checks = []
with fitz.open(pdf) as doc:
    assert doc.page_count >= 3, "expected a multipage PDF"
    text = "\n".join(page.get_text() for page in doc)
    for expected in ["中文检索唯一标记", "Café PDF-SELECTABLE-789", "中文单元格", "末页文字层校验码"]:
        assert expected in text, f"missing searchable text: {expected}"
    assert any(page.search_for("中文检索唯一标记") for page in doc), "Chinese search yields no PDF selection rectangle"
    assert doc[-1].search_for("末页文字层校验码"), "last page cannot find sentinel"
    checks.append("Chinese and Latin extract and search; last page is not clipped")
    assert all(f"第 {i} 段" in text for i in range(1, 66)), "pagination lost body text"
    checks.append("all 65 body paragraphs survive pagination")
    disclosure_text = ["补充说明", "详情折叠正文校验码", "Windows 安装", "选项卡第一页校验码",
                       "macOS 安装", "选项卡第二页校验码"]
    cursor = 0
    for expected in disclosure_text:
        assert text.count(expected) == 1, f"expected exactly one occurrence of {expected}"
        position = text.find(expected, cursor)
        assert position >= 0, f"disclosure text is out of document order: {expected}"
        assert any(page.search_for(expected) for page in doc), f"disclosure text is not searchable: {expected}"
        cursor = position + len(expected)
    assert ":::tabs" not in text and "+++ 补充说明" not in text, "unrendered delimiters leaked into the PDF"
    checks.append("closed details and all tabs print once in document order and remain searchable")
    images = [(page, image) for page in doc for image in page.get_image_info(xrefs=True)]
    managed = [(page, image) for page, image in images if (image['width'], image['height']) == (240, 120)]
    assert len(managed) == 1, f"expected one embedding of the synthetic image, found {len(managed)}"
    page, image = managed[0]
    assert page.search_for("中文检索唯一标记"), "test image appeared on an unexpected page"
    # Chromium may rasterize SVG filter effects on the Mermaid nodes. Allow
    # only those local bitmaps, in the fixture's chart region between math and the first alert.
    for other_page, other in images:
        if other_page.number == page.number and other == image:
            continue
        heading = other_page.search_for("6. 数学、图表、提示块与脚注")
        alert = other_page.search_for("说明提示块")
        rect = fitz.Rect(other['bbox'])
        assert heading and alert and heading[0].y1 < rect.y0 < rect.y1 < alert[0].y0, (other_page.number, rect)
        assert rect.width < other_page.rect.width / 2 and rect.height < other_page.rect.height / 5, rect
    box = fitz.Rect(image['bbox'])
    assert abs(box.width - 120) < 2 and abs((box.x0 + box.x1) / 2 - page.rect.width / 2) < 2, box
    pixels = page.get_pixmap(matrix=fitz.Matrix(2, 2))
    red = pixels.pixel(int((box.x0 + box.width / 4) * 2), int((box.y0 + box.height / 2) * 2))
    cyan = pixels.pixel(int((box.x0 + box.width * 3 / 4) * 2), int((box.y0 + box.height / 2) * 2))
    assert red[0] > 200 and red[1] < 80 and cyan[0] < 55 and cyan[2] > 150, (red, cyan)
    checks.append("authorized image embedded with original pixels, requested width and alignment; no page rasters")
    assert text.count("图片未加载") == 4, "all four unavailable images must be clearly marked"
    for n, page in enumerate(doc, 1):
        assert 594 < page.rect.width < 597 and 840 < page.rect.height < 844, page.rect
        assert page.get_text().strip(), f"blank page {n}"
        for x0, y0, x1, y1, *_ in page.get_text('words'):
            assert 12 <= x0 < x1 <= page.rect.width - 12 and 12 <= y0 < y1 <= page.rect.height - 12, f"text outside safe print area on page {n}"
        page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5)).save(pdf.with_name(f"pdf-page-{n}.png"))
    checks.append("all pages render at A4 with visible content and safe print edges")
    pdf.with_name("pdf-extracted.txt").write_text(text, encoding="utf-8")
    pdf.with_name("pdf-results.json").write_text(json.dumps({"pages": doc.page_count, "checks": checks}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(checks)} PDF checks passed ({doc.page_count} pages)")
