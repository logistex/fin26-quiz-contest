# 2026-12-07 23:03 KST
"""docs/4_report/build_pdf.py를 고치지 않고 불러, 세로 선 글꼴로 조판한 뒤 merge_tj.py의 후처리를 적용한다(시험용).
실행: python build_pdf_join.py <저장소의 docs/4_report/build_pdf.py> <원고.md> <결과.pdf> [--plain]
--plain: 글꼴과 후처리를 바꾸지 않고 원래대로 만듦(비교용)
--nojoin: 세로 선 글꼴로 조판만 하고 후처리는 하지 않음(비교용)"""
import importlib.util
import sys
from pathlib import Path

W = Path(__file__).resolve().parent
sys.path.insert(0, str(W))
from merge_tj import join_lines

build_py, src, out = Path(sys.argv[1]).resolve(), sys.argv[2], Path(sys.argv[3]).resolve()
plain = "--plain" in sys.argv
nojoin = "--nojoin" in sys.argv
sys.argv = [str(build_py), src, str(out)]
spec = importlib.util.spec_from_file_location("build_pdf", build_py)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod.TMP_HTML = W / f"_build_{out.stem}.html"   # 저장소 안에 임시 파일을 두지 않음
mod.TMP_PDF = W / f"_build_{out.stem}.pdf"

def face(fam, d, base, wt, name):
    return f'@font-face {{ font-family: "{fam}"; font-weight: {wt}; src: url("{(W / d / f"{base}-{name}.ttf").as_uri()}"); }}\n'


# 세로 선의 길이(글자 크기의 배수)는 줄 간격보다 길고, 문단과 문단의 간격보다 짧아야 함
# f165(-0.45~1.2): 본문 9.6pt 줄 높이 1.55, 표 7.9pt 줄 높이 1.42 / f146(-0.38~1.08): 각주 7.6pt 줄 높이 1.4
# fC(-0.52~1.388): 본문과 표 안의 코드 8.3pt, 7.2pt(본문 글자와 같은 길이가 되게 함) / fSC(-0.35~0.98): 각주 안의 코드 8.3pt
FACES = "".join(
    [face("PretTall", "f165", "PretTall", w, n) + face("PretTallS", "f146", "PretTall", w, n)
     for w, n in ((400, "Regular"), (600, "SemiBold"), (700, "Bold"))]
    + [face(f"{base}{suf}", d, base, w, n)
       for suf, d in (("C", "fC"), ("SC", "fSC")) for base in ("PretTall", "MenloTall")
       for w, n in ((400, "Regular"), (700, "Bold"))])
EXTRA = FACES + """
body { font-family: "PretTall", "Pretendard", "Apple SD Gothic Neo", sans-serif; }
code { font-family: "MenloTallC", "PretTallC", "Menlo", monospace; }
/* 코드 블록은 줄을 잇지 않음: 세로 선이 없는 글꼴을 씀 */
pre, pre code { font-family: "Menlo", "Pretendard", monospace; }
/* 각주는 줄 간격이 좁아(1.4) 세로 선이 짧은 글꼴을 씀: 각주와 각주는 나뉘어야 함 */
aside.footnotes { font-family: "PretTallS", "Pretendard", sans-serif; }
aside.footnotes code { font-family: "MenloTallSC", "PretTallSC", "Menlo", monospace; }
"""
orig_print = mod.chrome_print


def chrome_print(html_path, pdf_path):
    h = html_path.read_text(encoding="utf-8")
    h = h.replace("<head>", f'<head><base href="{build_py.parent.as_uri()}/">', 1)
    if not plain:
        h = h.replace("</style>", EXTRA + "</style>", 1)
    html_path.write_text(h, encoding="utf-8")
    orig_print(html_path, pdf_path)


mod.chrome_print = chrome_print
mod.main()
if not plain and not nojoin:
    print("후처리:", join_lines(str(out), str(out)))
