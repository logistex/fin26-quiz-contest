# 2026-12-07 21:57 KST
"""v2_parts/의 장별 파일을 보고서_v2.md 1개로 합친다.

실행: python3 docs/4_report/assemble_v2.py [조각 폴더] [결과.md]
- 인자가 없으면 v2_parts/를 보고서_v2.md로 합친다(v2)
- v3: python3 docs/4_report/assemble_v2.py docs/4_report/v3_parts docs/4_report/보고서_v3.md
- 차례: 00_표제지와요약.md, 01~11의 본문, 12_참고문헌.md, 부록 A(부록_01~부록_11), 부록_B.md, 부록_C.md
- 임시 번호([표 5-1], [그림 A9-2])를 문서 전체의 번호([표 12])로 바꾼다. 표제 줄은 줄의 처음이 번호인 줄이다
- 각 파일 끝의 주석 정의([^c5-1]: …)는 그대로 둔다(pandoc이 장 끝에 모음)
"""
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
PARTS = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE / "v2_parts"
OUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else HERE / "보고서_v2.md"
# v2의 결과가 바뀌지 않게 v2_parts의 첫 줄은 그대로 두고, 다른 조각 폴더는 합친 시각을 적음
STAMP = "2026-12-07 21:57" if PARTS.name == "v2_parts" else datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M")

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
# 번호가 바뀌었으므로 번호 뒤의 조사를 끝 숫자의 받침에 맞춤(받침 있음: 0, 1, 3, 6, 7, 8. ㄹ 받침: 1, 7, 8)
def josa(m):
    head, d, j = m.group(1), m.group(2)[-1], m.group(3)
    final, rieul = d in "013678", d in "178"
    pairs = {"과": "와", "와": "과", "은": "는", "는": "은", "이": "가", "가": "이", "을": "를", "를": "을"}
    want_final = j in ("과", "은", "이", "을")
    if j in ("으로", "로"):
        j = "으로" if (final and not rieul) else "로"
    elif j in pairs and want_final != final:
        j = pairs[j]
    return head + j
text = re.sub(r"(\[(?:표|그림) (\d+)\])(으로|로|과|와|은|는|을|를|이(?= |$)|가(?= |$))", josa, text)
OUT.write_text(f"<!-- {STAMP} KST -->\n\n" + text, encoding="utf-8")
print(f"{PARTS.name} → {OUT}")
print(f"표 {len(order['표'])}개, 그림 {len(order['그림'])}개, 줄 {text.count(chr(10))}")
if missing:
    print("표제가 없는 번호:", sorted(missing))
fn_ref = set(re.findall(r"\[\^([\w-]+)\](?!:)", text)); fn_def = re.findall(r"^\[\^([\w-]+)\]:", text, flags=re.M)
print("정의 없는 주석:", sorted(fn_ref - set(fn_def)), "쓰이지 않는 주석:", sorted(set(fn_def) - fn_ref), "겹친 주석:", sorted({k for k in fn_def if fn_def.count(k) > 1}))
