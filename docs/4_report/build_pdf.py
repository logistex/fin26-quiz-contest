# 2026-12-07 15:40 KST
"""보고서_초안.md를 A4 PDF로 만든다.

실행: <venv>/bin/python docs/4_report/build_pdf.py [원고.md] [결과.pdf]
인자가 없으면 보고서_초안.md를 report/9999_보고서.pdf로 만든다(v1).
v2: <venv>/bin/python docs/4_report/build_pdf.py docs/4_report/보고서_v2.md report/9999_보고서_v2.pdf
v3: <venv>/bin/python docs/4_report/build_pdf.py docs/4_report/보고서_v3.md report/9999_보고서_v3.pdf
필요한 것: pandoc, 구글 크롬, 파이썬 패키지 pypdf와 reportlab

차례
1. 마크다운을 표제지, 요약, 본문으로 나누어 pandoc으로 HTML로 바꾼다
2. 크롬으로 1번 인쇄해 제목마다 넣은 표지 글자로 쪽을 읽는다
3. 목차에 쪽 번호를 채우고 표지 글자를 뺀 뒤 다시 인쇄한다
4. 쪽 번호를 찍는다(표제지 없음, 요약과 목차는 로마 숫자를 아래 가운데,
   본문은 아라비아 숫자를 위 가운데. 장이 시작되는 쪽에도 적음: 저자의견_261208.md 1번)

조판(저자의견_261208.md 31번, 44번)
- 표마다 머리글을 뺀 모든 칸이 수치인 열을 머리글까지 우측 정렬하고, 그 열의 목록을 출력한다
- 목록 항목이 「가. 」, 「나. 」처럼 한글 번호로 시작하면 불릿 기호 대신 그 번호를 불릿의 자리에 둔다
"""
import html
import io
import re
import subprocess
import sys
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
SRC = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE / "보고서_초안.md"
OUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else HERE.parent.parent / "report" / "9999_보고서.pdf"  # 공고 4.1절 5번: 저장소의 report/에 둠
TMP_HTML = HERE / f"_build_{OUT.stem}.html"  # 그림의 상대 경로(evidence/…) 때문에 원고와 같은 폴더에 둠
TMP_PDF = HERE / f"_build_{OUT.stem}.pdf"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

CSS = """
@page { size: A4; margin: 24mm 17mm 20mm 17mm; }
* { box-sizing: border-box; }
/* Pretendard를 먼저 씀: 크롬이 만든 PDF에서 Apple SD Gothic Neo와 나눔고딕의 빈칸은 U+0001로 뽑혀 복사하면 띄어쓰기가 사라짐(2026-12-07 pypdf로 확인) */
body { font-family: "Pretendard", "Apple SD Gothic Neo", sans-serif;
       font-size: 9.6pt; line-height: 1.5; color: #111; word-break: keep-all; overflow-wrap: anywhere; }
h1 { font-size: 20pt; text-align: center; margin: 60mm 0 18mm; line-height: 1.35; }
h2 { font-size: 15pt; margin: 0 0 5mm; padding-bottom: 2mm; border-bottom: 1.2pt solid #111; }
h3 { font-size: 11.8pt; margin: 6mm 0 2.2mm; break-after: avoid; }
section.chapter, section.front { break-before: page; }
p { margin: 1.6mm 0; }
ul, ol { margin: 1mm 0 1mm 0; padding-left: 5.2mm; }
li { margin: 0.7mm 0; }
code { font-family: "Menlo", "Pretendard", monospace; font-size: 8.3pt; background: #f1f3f5; padding: 0 1.2pt; border-radius: 2pt; }
pre { background: #f6f7f8; border: 0.5pt solid #d0d4d9; padding: 2.5mm; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 7.8pt; line-height: 1.4; }
pre code { background: none; padding: 0; font-size: 7.8pt; }
table { border-collapse: collapse; width: 100%; margin: 2mm 0 2.5mm; font-size: 7.9pt; line-height: 1.42; }
th, td { border: 0.5pt solid #777; padding: 1.1mm 1.4mm; vertical-align: top; text-align: left; min-width: 17mm; }
th { background: #eceff2; }
td code, th code { font-size: 7.2pt; }
tr { break-inside: avoid; }
img { max-width: 100%; max-height: 178mm; display: block; margin: 3mm auto 1mm; border: 0.5pt solid #bbb; }
.cover table { width: 120mm; margin: 0 auto; font-size: 10.5pt; }
.cover td, .cover th { padding: 2mm 3mm; }
.cover ul { margin-top: 30mm; font-size: 8.5pt; color: #444; }
.toc div { display: flex; align-items: baseline; margin: 0.9mm 0; }
.toc .l2 { padding-left: 6mm; }
.toc .t { flex: 0 1 auto; }
.toc .d { flex: 1 1 auto; border-bottom: 0.6pt dotted #555; margin: 0 1.5mm; min-width: 6mm; }
.toc .n { flex: 0 0 auto; text-align: right; min-width: 8mm; }
section.chapter:not(.appx) img { max-height: 82mm; }
.row3 { display: flex; gap: 3mm; justify-content: center; align-items: flex-start; margin: 2mm 0 1mm; }
section.chapter:not(.appx) .row3 img { max-height: 125mm; width: 31%; margin: 0; object-fit: contain; object-position: top; }
section.chapter:not(.appx) img[src*="c4_er"] { max-height: 125mm; }
section.chapter:not(.appx) img[src*="evidence/c8_"] { max-height: 97mm; }
p:has(> img) { break-after: avoid; break-inside: avoid; }
p:has(> img) + p.cap, .row3 + p.cap { break-before: avoid; }
.cover td, .cover th { min-width: 0; }
p.cap { font-size: 8.6pt; font-weight: 600; text-align: center; margin: 2.5mm 0 1mm; break-after: avoid; }
aside.footnotes { margin-top: 4mm; font-size: 7.6pt; line-height: 1.4; color: #222; }
aside.footnotes hr { border: 0; border-top: 0.5pt solid #777; width: 40%; margin: 0 0 1.5mm; }
td.nw, td.nw code { white-space: nowrap; overflow-wrap: normal; word-break: keep-all; }
aside.footnotes ol { padding-left: 5mm; margin: 0; }
aside.footnotes li { margin: 0.3mm 0; overflow-wrap: anywhere; }
aside.footnotes p { margin: 0; }
a.footnote-ref { text-decoration: none; color: #111; }
sup { font-size: 6.5pt; line-height: 0; }
th.num, td.num { text-align: right !important; }
li.han { list-style: none; }
li.han .hn { display: inline-block; width: 5.2mm; margin-left: -5.2mm; }
.mk { position: absolute; font-size: 2px; color: #fff; line-height: 1; }
"""


NUM = r"[+\-−]?\d[\d,]*(?:\.\d+)?(?: ?(?:%|[A-Za-z]{1,3}|[가-힣]{1,2}))?"  # 수, 단위가 붙은 수(「31쪽」, 「120 ms」)
NUM_CELL = re.compile(rf"{NUM}(?: ?(?:/|→|~) ?{NUM})?")  # 수 2개를 나란히 적은 칸(「5816 / 5816」, 「1 → 0」)
HEX = re.compile(r"(?=.*[a-f])[0-9a-f]{7,40}")  # 커밋 번호(「754641e」는 수와 단위의 모양이어서 따로 뺌)
NUM_COLS = []  # 수치 열로 판정한 열: (표의 표제나 차례, 열의 머리글, 칸의 예)


def cell_text(c: str) -> str:
    c = re.sub(r"<sup>.*?</sup>|<a [^>]*footnote-ref[^>]*>.*?</a>", "", c, flags=re.S)  # 주석 번호는 판정에서 뺌
    return html.unescape(re.sub(r"<[^>]+>", "", c)).strip()


def align_numbers(out: str) -> str:
    """표마다 머리글을 뺀 모든 칸이 수치인 열에 class="num"을 붙임(빈 칸과 「-」만 있는 열은 빼고, 수치 칸이 1개 이상 있어야 함)."""
    def table(m):
        t = m.group(0)
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", t, flags=re.S)
        cells = [re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", r, flags=re.S) for r in rows]
        if len(cells) < 2 or "<th" not in rows[0]:
            return t
        head, body = [cell_text(c) for c in cells[0]], [[cell_text(c) for c in r] for r in cells[1:]]
        cols = set()
        for i, h in enumerate(head):
            col = [r[i] for r in body if i < len(r)]
            vals = [v for v in col if v not in ("", "-", "–")]
            if h in ("번호", "순서", "차례", "단계"):  # 일련번호 열은 수치가 아니라 이름이므로 좌측에 둠(저자의견_261208.md 31번)
                continue
            if vals and all(NUM_CELL.fullmatch(v) and not HEX.fullmatch(v) for v in vals):
                cols.add(i)
                cap = re.findall(r'<p(?: class="cap")?>(\[표 [^\]]+\][^<]*)', out[:m.start()])
                NUM_COLS.append((cap[-1].strip() if cap else "표제 없음", h, ", ".join(vals[:3])))
        if not cols:
            return t

        def row(rm):
            n = -1
            def cell(cm):
                nonlocal n
                n += 1
                return f'<{cm.group(1)} class="num"{cm.group(2)}>' if n in cols else cm.group(0)
            return re.sub(r"<(t[hd])([^>]*)>", cell, rm.group(0))
        return re.sub(r"<tr[^>]*>.*?</tr>", row, t, flags=re.S)
    out = re.sub(r"<table.*?</table>", table, out, flags=re.S)
    # 날짜, 태그, 짧은 이름만 있는 칸은 낱말 가운데에서 줄이 나뉘지 않게 함(2026-12-08 쪽별 확인에서 찾음)
    return re.sub(r"<td>(\s*(?:<code>)?(?:\d{4}-\d{2}-\d{2}|[A-Z]{2,}_\d{2}_\d{2}|서브에이전트)(?:</code>)?\s*)</td>", r'<td class="nw">\1</td>', out)


def pandoc(md: str) -> str:
    # 각주([^이름])는 장(##)의 끝에 모아 둠: 크롬의 인쇄는 쪽 아래의 각주를 배치하지 못함
    r = subprocess.run(["pandoc", "-f", "gfm+footnotes", "-t", "html", "--wrap=none", "--reference-location=section"],
                       input=md, capture_output=True, text=True, check=True)
    out = re.sub(r'<a href="#fnref\d+" class="footnote-back"[^>]*>.*?</a>', "", r.stdout)
    # 「[표 N] 제목」, 「[그림 N] 제목」 줄에 표제의 모양을 줌
    out = re.sub(r"<p>(\[(?:표|그림) [^\]]+\] )", r'<p class="cap">\1', out)
    # 「가. 」, 「나. 」로 시작하는 목록 항목: 불릿 기호를 없애고 한글 번호를 불릿의 자리에 둠
    out = re.sub(r"<li>(\s*(?:<p>)?)([가나다라마바사아자차카타파하]\.) ", r'<li class="han">\1<span class="hn">\2</span>', out)
    return align_numbers(out)


def chrome_print(html_path: Path, pdf_path: Path) -> None:
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={pdf_path}", html_path.as_uri()],
                   check=True, capture_output=True, timeout=300)


def roman(n: int) -> str:
    out = ""
    for v, s in ((10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i")):
        while n >= v:
            out += s
            n -= v
    return out


def main() -> None:
    text = SRC.read_text(encoding="utf-8")
    text = re.sub(r"\A<!--.*?-->\s*", "", text, flags=re.S)
    i_sum = text.index("\n## 요약")
    i_toc = text.index("\n## 목차")
    i_body = text.index("\n## 1. ")
    cover_md, summary_md, body_md = text[:i_sum], text[i_sum:i_toc], text[i_body:]

    cover_html, summary_html = pandoc(cover_md), pandoc(summary_md)
    body_html = pandoc(body_md)
    heads = []  # (level, title_html, marker)

    def mark(m):
        level, attrs, inner = int(m.group(1)), m.group(2), m.group(3)
        key = f"QZH{len(heads):04d}Q"
        heads.append((level, inner, key))
        return f"<h{level}{attrs}>@@{key}@@{inner}</h{level}>"

    body_html = re.sub(r"<h([23])([^>]*)>(.*?)</h\1>", mark, body_html, flags=re.S)
    # 장(h2)마다 새 쪽에서 시작하는 section으로 나눔
    parts = re.split(r"(?=<h2[ >])", body_html)
    # 부록의 장에는 appx를 붙임: 번호가 붙은 장(본문)의 그림만 높이를 줄임
    body_html = "".join(
        f'<section class="chapter{" appx" if re.match(r"<h2[^>]*>(?:@@QZH[0-9]{4}Q@@)?(?:부록|참고)", p) else ""}">{p}</section>'
        for p in parts if p.strip())

    def build(pages: dict | None) -> str:
        toc = []
        for level, inner, key in heads:
            title = re.sub(r"<[^>]+>", "", inner)
            n = "" if pages is None else str(pages[key])
            toc.append(f'<div class="l{level - 1}"><span class="t">{html.escape(html.unescape(title))}</span>'
                       f'<span class="d"></span><span class="n">{n}</span></div>')
        b = body_html
        if pages is None:
            b = re.sub(r"@@(QZH\d{4}Q)@@", r'<span class="mk">\1</span>', b)
            front_mark = '<span class="mk">QZFRONTQ</span>'
            body_mark = '<span class="mk">QZBODYQ</span>'
        else:
            b = re.sub(r"@@QZH\d{4}Q@@", "", b)
            front_mark = body_mark = ""
        return (f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>공정한 온라인 퀴즈 대회 웹 앱의 구현과 검증</title>'
                f"<style>{CSS}</style></head><body>"
                f'<section class="cover">{cover_html}</section>'
                f'<section class="front">{front_mark}{summary_html}</section>'
                f'<section class="front toc"><h2>목차</h2>{"".join(toc)}</section>'
                f"{body_mark}{b}</body></html>")

    # 1번째 인쇄: 표지 글자로 쪽을 읽음
    TMP_HTML.write_text(build(None), encoding="utf-8")
    chrome_print(TMP_HTML, TMP_PDF)
    reader = PdfReader(str(TMP_PDF))
    where = {}
    for pno, page in enumerate(reader.pages):
        for key in re.findall(r"QZ(?:H\d{4}|FRONT|BODY)Q", page.extract_text() or ""):
            where.setdefault(key, pno)
    missing = [k for _, _, k in heads if k not in where]
    if missing or "QZFRONTQ" not in where:
        sys.exit(f"표지 글자를 읽지 못한 제목이 있음: {missing[:5]} front={'QZFRONTQ' in where}")
    first_body = where[heads[0][2]]
    pages = {k: where[k] - first_body + 1 for _, _, k in heads}
    n1 = len(reader.pages)

    # 2번째 인쇄: 목차에 쪽 번호를 채우고 표지 글자를 뺌
    TMP_HTML.write_text(build(pages), encoding="utf-8")
    chrome_print(TMP_HTML, TMP_PDF)
    reader = PdfReader(str(TMP_PDF))
    if len(reader.pages) != n1:
        sys.exit(f"두 번의 인쇄에서 쪽 수가 다름: {n1} / {len(reader.pages)}")

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    for pno in range(n1):
        c.setFont("Helvetica", 9)
        if pno == 0:
            pass  # 표제지
        elif pno < first_body:
            c.drawCentredString(w / 2, 11 * 2.8346, roman(pno + 1))
        else:  # 장이 시작되는 쪽에도 적음
            c.drawCentredString(w / 2, h - 13 * 2.8346, str(pno - first_body + 1))
        c.showPage()
    c.save()
    stamp = PdfReader(io.BytesIO(buf.getvalue()))
    writer = PdfWriter(clone_from=reader)
    for pno, page in enumerate(writer.pages):
        page.merge_page(stamp.pages[pno])
    # PDF 보기 앱의 옆 칸에 보이는 목차(책갈피): 장 아래에 절을 둠
    writer.add_outline_item("요약", where["QZFRONTQ"])
    parent = None
    for lv, inner, k in heads:
        title = html.unescape(re.sub(r"<[^>]+>", "", inner))
        if lv == 2:
            parent = writer.add_outline_item(title, where[k])
        else:
            writer.add_outline_item(title, where[k], parent=parent)
    writer.page_mode = "/UseOutlines"
    # 책갈피의 뿌리에 /Type을 넣고 하위가 없는 항목의 /Count 0을 지움(PDF 규격의 모양에 맞춤).
    # 2026-12-07 시험: 이 고침이 없는 PDF도 맥의 미리보기에서 새로 열면 목차가 보였음.
    # 미리보기는 열려 있는 창의 목차를 파일이 바뀌어도 다시 읽지 않으므로, PDF를 다시 만들면 창을 닫고 다시 엶
    outlines = writer._root_object["/Outlines"]
    outlines[NameObject("/Type")] = NameObject("/Outlines")
    stack = [outlines["/First"].get_object()]
    while stack:
        node = stack.pop()
        if "/Count" in node and int(node["/Count"]) == 0:
            del node["/Count"]
        if "/First" in node:
            stack.append(node["/First"].get_object())
        if "/Next" in node:
            stack.append(node["/Next"].get_object())
    writer.add_metadata({"/Title": "공정한 온라인 퀴즈 대회 웹 앱의 구현과 검증"})
    OUT.parent.mkdir(exist_ok=True)
    with open(OUT, "wb") as f:
        writer.write(f)
    TMP_HTML.unlink()
    TMP_PDF.unlink()
    print(f"쪽 수 {n1}(표제지와 요약·목차 {first_body}쪽, 본문 {n1 - first_body}쪽), 제목 {len(heads)}개, 파일 {OUT.name}")
    back = [pages[k] for lv, inner, k in heads if lv == 2 and not re.match(r"\d+\. ", re.sub(r"<[^>]+>", "", inner))]
    if back:
        print(f"번호가 붙은 장(1장~)의 쪽 수 {back[0] - 1}, 그 뒤(참고 문헌, 부록) {n1 - first_body - back[0] + 1}쪽")
    for lv, inner, k in heads:
        if lv == 2:
            print(f"  {pages[k]:>4}  {re.sub(r'<[^>]+>', '', inner)}")
    print(f"우측 정렬한 수치 열 {len(NUM_COLS)}개(표, 열의 머리글, 칸의 예)")
    for cap, h, ex in NUM_COLS:
        print(f"  {cap[:40]} | {h} | {ex}")


if __name__ == "__main__":
    main()
