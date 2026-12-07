# 2026-12-07 23:02 KST
"""크롬이 만든 PDF를 맥의 미리보기(PDFKit)에서 복사할 때 문단의 줄들이 줄바꿈 없이 이어지게 고친다.

조건: 본문을 세로 선을 넣은 TTF 글꼴(make_tall_font.py)로 조판한 PDF여야 한다(글자 상자가 위아래 줄과 겹쳐야 함).
하는 일(쪽마다 내용 흐름을 다시 씀)
1. 한 덩어리(BT~ET) 안에서 글꼴이 같은 이어진 Tj들을 TJ 1개로 합친다(글자의 놓이는 곳은 그대로)
2. 쪽의 자르는 틀 밖에 놓인 글 덩어리를 지운다. 크롬은 TTF 글꼴의 글을 쪽 밖까지 내보내므로(다음 쪽의 첫 줄이
   앞 쪽의 틀 아래에 보이지 않게 들어 있음), 그대로 두면 앞 쪽의 글을 뽑을 때 다음 쪽의 첫 줄이 딸려 나온다
3. 줄의 마지막 TJ 끝에, 다음 줄의 첫 글자가 놓이는 x로 되돌아가 빈칸 글자 1개를 놓는다.
   줄의 마지막 글자가 - _ / 이면(낱말 가운데에서 줄이 바뀜) 빈칸 대신 낱말 잇기 글자(U+2060)로 뽑히는 글자를 놓는다.
   PDFKit은 이어진 두 덩어리의 상자가 가로와 세로로 모두 겹쳐야 한 줄로 잇기 때문이다(2026-12-07 시험)
대상: Type0(Identity-H) 글꼴의 글. Type3 등 다른 글꼴의 글은 그대로 둔다.
실행: python merge_tj.py 입력.pdf 결과.pdf"""
import re
import sys
import pikepdf
from pikepdf import Operator, Array, String


def font_info(font):
    """(기본 넓이, {글자 번호: 넓이}, 빈칸의 글자 번호, 글자 상자의 높이, {글자 번호: 유니코드}) 또는 None"""
    if font.get("/Subtype") != "/Type0":
        return None
    d = font.DescendantFonts[0]
    dw, w, arr, i = float(d.get("/DW", 1000)), {}, d.get("/W", []), 0
    while i < len(arr):
        c = int(arr[i])
        if isinstance(arr[i + 1], Array):
            for k, v in enumerate(arr[i + 1]):
                w[c + k] = float(v)
            i += 2
        else:
            for k in range(c, int(arr[i + 1]) + 1):
                w[k] = float(arr[i + 2])
            i += 3
    uni, cm = {}, font.get("/ToUnicode")
    if cm is not None:
        t = cm.read_bytes().decode("latin1")
        for m in re.finditer(r"^<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>\s*$", t, flags=re.M):
            uni[int(m.group(1), 16)] = int(m.group(2), 16)
        for m in re.finditer(r"^<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>\s*$", t, flags=re.M):
            a, b, u = (int(m.group(n), 16) for n in (1, 2, 3))
            for k in range(a, b + 1):
                uni[k] = u + k - a
    sp = next((c.to_bytes(2, "big") for c, u in uni.items() if u == 0x20), None)
    bbox = d.get("/FontDescriptor", {}).get("/FontBBox")
    h = (float(bbox[3]) - float(bbox[1])) / 1000 if bbox is not None else 1.2   # 글자 상자의 높이(글자 크기의 배수)
    return dw, w, sp, h, uni


JOINER_CMAP = (b"/CIDInit /ProcSet findresource begin 12 dict begin begincmap "
               b"/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def "
               b"/CMapName /Adobe-Identity-UCS def /CMapType 2 def "
               b"1 begincodespacerange <0000> <FFFF> endcodespacerange "
               b"1 beginbfchar <%s> <2060> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end")
MIDWORD = set("-_/")   # 줄의 마지막 글자가 이것이면 낱말 가운데에서 줄이 바뀐 것으로 다룸(빈칸을 넣지 않음)


def process_page(pdf, page, stat):
    fonts = page.get("/Resources", {}).get("/Font", {})
    cache = {}

    def fi(name):
        if name not in cache:
            cache[name] = font_info(fonts[name]) if name in fonts else None
        return cache[name]

    def adv(info, fs, s):
        dw, w = info[0], info[1]
        return sum(w.get(int.from_bytes(s[i:i + 2], "big"), dw) for i in range(0, len(s), 2)) * fs / 1000

    out = []
    cur = None      # 지금 글꼴의 (정보, 크기)
    cur_name = None
    run = None      # 합치는 중인 TJ
    carry = 0.0     # 지운 Td의 dx 합(다음에 남기는 Td에 더함)
    lm_x = 0.0      # 줄 행렬의 x(Tm의 e에 Td의 dx를 더한 값)
    y = None        # 지금 덩어리의 Tm의 f
    last_tj = None  # 지금 덩어리의 마지막 TJ: (TJ의 배열, 글꼴 정보, 크기, 끝나는 x)
    ctm, stack = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0), []
    rect, clip = None, None     # 크롬이 쪽 머리에 두는 자르는 틀(re W* n)
    bt_idx, drop = None, False  # 지금 덩어리가 시작된 곳과, 틀 밖이라 지울지
    cand = None     # 앞 덩어리의 마지막 TJ와 그 y. 다음 덩어리가 아랫줄이면 줄의 끝임

    def flush():
        nonlocal run, carry, last_tj
        if run is None:
            return
        arr = Array(run["arr"])
        out.append(([arr], Operator("TJ")))
        info, fs = run["cur"]
        last_tj = (arr, info, fs, run["x"] + adv(info, fs, run["last"]), run["last"], run["font"], len(out))
        carry += run["skipped"]
        if run["pend"] is not None:      # 합치려고 쥐고 있던 Td를 그대로 내보냄
            out.append(([run["pend"] + carry, 0], Operator("Td")))
            carry = 0.0
        run = None
        stat["tj"] = stat.get("tj", 0) + 1

    def end_line(next_x):
        """앞 줄의 마지막 TJ 끝에서 다음 줄의 머리(next_x)로 되돌아가 빈칸을 놓음.
        줄이 낱말 가운데에서 바뀌었으면 빈칸 대신, 낱말 잇기 글자(U+2060)로 뽑히는 글꼴 사본의 빈칸 2개를 놓음"""
        nonlocal cand, bt_idx
        arr, info, fs, x_end, last, fname, at = cand[0]
        sp = info[2]
        cand = None
        if not sp:
            return
        back = round((x_end - next_x) * 1000 / fs, 3)
        last_ch = chr(info[4].get(int.from_bytes(last[-2:], "big"), 0x20))
        if last_ch in MIDWORD:
            zname = fname + "z"
            if zname not in fonts:
                z = pikepdf.Dictionary(fonts[fname])
                z.ToUnicode = pdf.make_stream(JOINER_CMAP % sp.hex().encode())
                fonts[zname] = pdf.make_indirect(z)
            spw = info[1].get(int.from_bytes(sp, "big"), info[0])
            out[at:at] = [([pikepdf.Name(zname), fs], Operator("Tf")),
                          ([Array([String(sp), round(back + spw, 3), String(sp)])], Operator("TJ")),
                          ([pikepdf.Name(fname), fs], Operator("Tf"))]
            if bt_idx is not None and bt_idx >= at:
                bt_idx += 3
            stat["joiner"] = stat.get("joiner", 0) + 1
        else:
            arr.append(back)
            arr.append(String(sp))
            stat["sp"] = stat.get("sp", 0) + 1

    for ops, op in pikepdf.parse_content_stream(page):
        o = str(op)
        if o == "Tj" and cur and cur[0]:
            info, fs = cur
            s = bytes(ops[0])
            if run is None:
                run = {"arr": [String(s)], "last": s, "pend": None, "skipped": 0.0, "cur": cur, "x": lm_x, "font": cur_name}
            else:
                if run["pend"] is not None:
                    adj = -(run["pend"] - adv(info, fs, run["last"])) * 1000 / fs
                    if abs(adj) > 0.01:
                        run["arr"].append(round(adj, 3))
                    run["skipped"] += run["pend"]
                    run["x"] = lm_x
                    run["pend"] = None
                else:
                    run["x"] += adv(info, fs, run["last"])
                run["arr"].append(String(s))
                run["last"] = s
            continue
        if o == "Td" and run is not None and run["pend"] is None and float(ops[1]) == 0:
            run["pend"] = float(ops[0])
            lm_x += run["pend"]
            continue
        flush()
        if o == "Td":
            lm_x += float(ops[0])
            if carry:
                ops = [float(ops[0]) + carry, ops[1]]
                carry = 0.0
        if o == "q":
            stack.append(ctm)
        elif o == "Q" and stack:
            ctm = stack.pop()
        elif o == "cm":
            m = [float(v) for v in ops]
            ctm = (m[0] * ctm[0] + m[1] * ctm[2], m[0] * ctm[1] + m[1] * ctm[3],
                   m[2] * ctm[0] + m[3] * ctm[2], m[2] * ctm[1] + m[3] * ctm[3],
                   m[4] * ctm[0] + m[5] * ctm[2] + ctm[4], m[4] * ctm[1] + m[5] * ctm[3] + ctm[5])
        elif o == "re" and clip is None:
            rect = [float(v) for v in ops]
        elif o in ("W", "W*") and clip is None and rect:
            ys = [ctm[1] * rect[0] + ctm[3] * yy + ctm[5] for yy in (rect[1], rect[1] + rect[3])]
            clip = (min(ys), max(ys))           # 쪽의 좌표(pt)로 본 틀의 아래와 위
        if o == "BT":
            carry, last_tj = 0.0, None
            bt_idx, drop = len(out), False
        if o == "Tm":
            carry, lm_x = 0.0, float(ops[4])
            y = float(ops[5])
            if clip and cur and cur[0]:
                # 크롬은 한 줄을 두 쪽에 나누지 않으므로, 글자의 밑줄(baseline)이 틀 밖이면 다른 쪽의 줄임
                dev_y = ctm[1] * lm_x + ctm[3] * y + ctm[5]
                if not (clip[0] - 0.5 <= dev_y <= clip[1] + 0.5):
                    drop = True
            if cand and not drop:
                # 아랫줄이고 줄 간격이 글자 상자의 높이보다 좁을 때(상자가 세로로 겹칠 때)만 줄의 끝으로 다룸
                if float(ops[0]) == 1 and 0.5 < y - cand[1] < cand[0][1][3] * cand[0][2]:
                    end_line(lm_x)
                elif abs(y - cand[1]) > 0.5:
                    cand = None
        if o == "Tf":
            cur_name = str(ops[0])
            cur = (fi(cur_name), float(ops[1]))
        if o == "ET" and drop:
            del out[bt_idx:]
            stat["dropped"] = stat.get("dropped", 0) + 1
            bt_idx, drop = None, False
            continue
        if o == "ET" and last_tj:
            cand = (last_tj, y)
        out.append((ops, op))
    page.Contents = pdf.make_stream(pikepdf.unparse_content_stream(out))


def join_lines(src, dst):
    pdf = pikepdf.open(src, allow_overwriting_input=True)
    stat = {}
    for p in pdf.pages:
        process_page(pdf, p, stat)
    pdf.save(dst)
    return stat


if __name__ == "__main__":
    print(sys.argv[2], join_lines(sys.argv[1], sys.argv[2]))
