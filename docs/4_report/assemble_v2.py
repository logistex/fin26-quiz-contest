# 2026-12-07 21:57 KST
"""v2_parts/의 장별 파일을 보고서_v2.md 1개로 합친다.

실행: python3 docs/4_report/assemble_v2.py
- 차례: 00_표제지와요약.md, 01~11의 본문, 12_참고문헌.md, 부록 A(부록_01~부록_11), 부록_B.md, 부록_C.md
- 임시 번호([표 5-1], [그림 A9-2])를 문서 전체의 번호([표 12])로 바꾼다. 표제 줄은 줄의 처음이 번호인 줄이다
- 각 파일 끝의 주석 정의([^c5-1]: …)는 그대로 둔다(pandoc이 장 끝에 모음)
"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PARTS = HERE / "v2_parts"
OUT = HERE / "보고서_v2.md"

def read(name):
    p = PARTS / name
    return re.sub(r"\A<!--.*?-->\s*", "", p.read_text(encoding="utf-8"), flags=re.S).strip() + "\n"

body = sorted(p.name for p in PARTS.glob("[0-9][0-9]_*.md"))
front = [n for n in body if n.startswith("00_")]
chapters = [n for n in body if "01_" <= n[:3] <= "11_"]
refs = [n for n in body if n.startswith("12_")]
appx = sorted(p.name for p in PARTS.glob("부록_[0-9][0-9].md"))
out = [read(n) for n in front + chapters + refs]
out += [read(n) for n in appx]
out += [read(n) for n in ("부록_B.md", "부록_C.md") if (PARTS / n).exists()]
text = "\n".join(out)

KEY = r"(표|그림) ([A-Z]?\d+-\d+[a-z]?)"
order = {"표": [], "그림": []}
for line in text.splitlines():
    m = re.match(r"\s*(?:\*\*)?\[" + KEY + r"\]", line)
    if m and m.group(2) not in order[m.group(1)]:
        order[m.group(1)].append(m.group(2))
missing = set()
def sub(m):
    kind, key = m.group(1), m.group(2)
    if key not in order[kind]:
        missing.add(f"{kind} {key}")
        return m.group(0)
    return f"[{kind} {order[kind].index(key) + 1}]"
text = re.sub(r"\[" + KEY + r"\]", sub, text)
OUT.write_text("<!-- 2026-12-07 21:57 KST -->\n\n" + text, encoding="utf-8")
print(f"표 {len(order['표'])}개, 그림 {len(order['그림'])}개, 줄 {text.count(chr(10))}")
if missing:
    print("표제가 없는 번호:", sorted(missing))
fn_ref = set(re.findall(r"\[\^([\w-]+)\](?!:)", text)); fn_def = re.findall(r"^\[\^([\w-]+)\]:", text, flags=re.M)
print("정의 없는 주석:", sorted(fn_ref - set(fn_def)), "쓰이지 않는 주석:", sorted(set(fn_def) - fn_ref), "겹친 주석:", sorted({k for k in fn_def if fn_def.count(k) > 1}))
