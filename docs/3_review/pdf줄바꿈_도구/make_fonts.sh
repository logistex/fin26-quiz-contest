#!/bin/sh
# 보고서용 세로 상자 글꼴 4벌을 만든다(점 방식). 실행: sh make_fonts.sh <파이썬> (이 폴더에서)
PY=$1
mk(){ # 폴더 아래 위 글꼴들
  d=$1; lo=$2; hi=$3; shift 3; mkdir -p $d
  for x in "$@"; do $PY make_tall_font.py ${x%%:*} $d/${x##*:}.ttf $lo $hi points | tail -1; done
}
P3="Pretendard-Regular.otf:PretTall-Regular Pretendard-SemiBold.otf:PretTall-SemiBold Pretendard-Bold.otf:PretTall-Bold"
C4="Pretendard-Regular.otf:PretTall-Regular Pretendard-Bold.otf:PretTall-Bold Menlo-Regular.ttf:MenloTall-Regular Menlo-Bold.ttf:MenloTall-Bold"
mk f165 -0.45 1.2 $P3      # 본문 9.6pt(줄 높이 1.55), 표 7.9pt(1.42)
mk f146 -0.38 1.08 $P3     # 각주 7.6pt(1.4)
mk fC -0.52 1.388 $C4      # 본문과 표 안의 코드 8.3pt, 7.2pt
mk fSC -0.35 0.98 $C4      # 각주 안의 코드 8.3pt
