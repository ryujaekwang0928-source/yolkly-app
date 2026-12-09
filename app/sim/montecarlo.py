"""
가게 1곳(사장 1 + 직원 2, 독일 소형 카페·식당)의 한 주를 10,000번 뽑아 보는 시간 모델.
- 조작 수: 우리 앱에서 실제로 잰 값(taps.py)
- 해석 오류율: 규칙 해석기 측정값(parser_eval.mjs). AI 해석기는 측정 못 함 → '가정' 시나리오로 따로.
- 조작 시간: KLM 계열 값(K 0.28s, M 1.2s), 스마트폰 타자 평균 36.2 WPM(Palin 2019) → 한글·한 손·현장 보정
- 기존 방식(종이·WhatsApp·엑셀·기억) 시간과 빈도는 '가정'. 범위로 넣고 결과도 범위로 낸다.
"""
import random, statistics as st, json
random.seed(7)
N = 10_000
T = lambda a, m, b: random.triangular(a, b, m)

# ---- 측정값 ----
TAPS = {'waste': 3, 'stock': 3, 'purchase': 3, 'note': 3}      # cap-open + send + ✓ (taps.py)
CHARS = {'waste': 9, 'stock': 8, 'purchase': 18, 'note': 13}    # taps.py 평균 문장 길이
ERR_RULE = {'clean': 1 - 0.92, 'rough': 1 - 0.44, 'de': 1 - 0.20}   # 한 건이라도 틀릴 확률 (parser_eval)
FIX_FIELDS_RULE = {'clean': 0.08, 'rough': 0.75, 'de': 1.4}         # 평균 고칠 칸 수
# ---- 가정: AI 해석기 (측정 전) ----
ERR_AI = {'clean': 0.03, 'rough': 0.15, 'de': 0.20}
FIX_FIELDS_AI = {'clean': 0.03, 'rough': 0.2, 'de': 0.3}

def tool_record(kind, style, parser, voice_share):
    """한 건 기록하는 시간(초)."""
    K = T(0.5, 0.8, 1.2)             # 터치 1회(손가락 이동 포함, 현장)
    M = T(0.6, 1.2, 1.35)            # 생각·확인
    cps_type = T(1.2, 2.0, 3.0)      # 한글 한 손 타자(36 WPM≈3cps 영어 기준에서 낮춤)
    cps_voice = T(3.0, 4.5, 6.0)     # 키보드 마이크 받아쓰기
    use_voice = random.random() < voice_share
    entry = CHARS[kind] / (cps_voice if use_voice else cps_type) + (T(1, 2, 4) if use_voice else 0)
    ai_wait = T(1.5, 2.5, 5.0) if parser == 'ai' else 0
    err = (ERR_AI if parser == 'ai' else ERR_RULE)[style]
    fixf = (FIX_FIELDS_AI if parser == 'ai' else FIX_FIELDS_RULE)[style]
    fix = 0
    if random.random() < err:
        fix = max(1, round(fixf / max(err, 1e-9))) * T(3, 5, 9)   # 틀린 칸마다 찾아 고치기
    return M + TAPS[kind] * K + entry + ai_wait + M + fix

def session_overhead():
    return T(3, 5, 9)   # 폰 꺼내기·잠금 풀기·앱 열기

def week(parser='rule', voice_share=0.5, staff_can_use=False, bundle=1.6, order_cut=0.0, receipt_cut=0.3):
    r = {}
    days = 6
    # 하루 사건 수 (가정)
    ev = {'waste': T(1, 2, 4), 'stock': T(3, 5, 8), 'purchase': T(1, 2.5, 4), 'note': T(1, 2, 3)}
    receipts_day = T(1, 2, 4)
    # 누가 말하나: 직원이 쓸 수 있으면 직원이 60%, 아니면 사장이 전부(직원은 사장에게 말로 전달)
    staff_share = 0.6 if staff_can_use else 0.0
    style_owner = {'clean': 0.5, 'rough': 0.45, 'de': 0.05}
    style_staff = {'clean': 0.2, 'rough': 0.5, 'de': 0.3}
    pick = lambda d: random.choices(list(d), weights=list(d.values()))[0]

    owner_tool = staff_tool = 0.0
    relay = 0.0   # 직원이 쓸 수 없을 때: 직원 → 사장 말 전달 시간(양쪽)
    n_records = 0
    for _ in range(days):
        for kind, rate in ev.items():
            n = max(0, round(random.gauss(rate, rate * 0.3)))
            for _ in range(n):
                by_staff = random.random() < staff_share
                style = pick(style_staff if by_staff else style_owner)
                t = tool_record(kind, style, parser, voice_share)
                if by_staff: staff_tool += t
                else:
                    owner_tool += t
                    if kind in ('stock', 'note') and not staff_can_use: relay += T(10, 20, 40)
                n_records += 1
        sessions = n_records / bundle
    owner_tool += (n_records * (1 - staff_share) / bundle) * session_overhead()
    staff_tool += (n_records * staff_share / bundle) * session_overhead()

    # 영수증: 사진 1장 = 촬영 + AI 읽기 대기 + 줄 확인(줄 6~12개, 줄당 1~2초 훑기, 10%는 1줄 고침)
    rc = sum(T(15, 22, 35) + T(4, 8, 15) + random.randint(6, 12) * T(1, 1.5, 2.5) + (T(5, 8, 15) if random.random() < 0.3 else 0) for _ in range(round(receipts_day * days)))
    owner_tool += rc
    # 세금·관청: 앱에서 기한 보기·단계 체크 (주 3~6회, 회당 10~30초) + 세무사 연락은 그대로(아래 기존과 동일 부분 제외)
    owner_tool += T(3, 4, 6) * T(10, 20, 30)
    # 아침 확인 (홈 보고 승인 몇 개): 하루 30~90초
    owner_tool += days * T(30, 50, 90)

    # ---------- 기존 방식 (가정) ----------
    base_owner = 0.0
    base_staff = 0.0
    # 인수인계: WhatsApp·종이·말. 건당 60~180초, 10~20%는 전달 누락 → 다시 확인·재작업 5~15분
    handovers = ev['note'] * days
    base_staff += handovers * T(60, 90, 180) * 0.6
    base_owner += handovers * T(60, 90, 180) * 0.4 + handovers * T(0.1, 0.15, 0.2) * T(300, 600, 900)
    # 재고·발주 준비: 매일 훑어보고 메모·전화 (5~15분) — 지금 앱은 발주 제안이 없어 이 시간은 그대로 남음
    order_prep = days * T(300, 540, 900)
    # 영수증 정리: 월 1~2시간 → 주당 환산 / 앱도 종이 보관은 그대로 필요(GoBD) → 앱이 줄여 주는 몫은 분류·합계 일부만
    receipt_sort = T(60, 90, 120) * 60 / 4.33
    # 원가 계산: 분기 2~4시간 엑셀, 가게의 절반은 아예 안 함 → 주당 환산
    cost_review = (T(2, 3, 4) * 3600 / 13) if random.random() < 0.5 else 0
    # 기한 챙기기: 달력·세무사 확인·머릿속 걱정 주 20~40분 (DEHOGA 관료 업무 주 12.2시간 중 일부로 가정)
    deadline_track = T(20, 30, 40) * 60
    base_owner += receipt_sort + cost_review + deadline_track
    # 앱을 써도 남는 기존 일: 발주 준비 전부, 영수증 종이 정리 70%, 기한 관련 세무사 연락 50%
    leftover_owner = order_prep * (1 - order_cut * T(0.7, 1.0, 1.2)) + receipt_sort * (1 - receipt_cut * T(0.7, 1.0, 1.2)) + deadline_track * T(0.4, 0.5, 0.6)
    base_owner += order_prep

    r['owner_base_min'] = base_owner / 60
    r['owner_tool_min'] = (owner_tool + relay * 0.5 + leftover_owner) / 60
    r['staff_base_min'] = base_staff / 60
    r['staff_tool_min'] = (staff_tool + relay * 0.5 + base_staff * (0.15 if staff_can_use else 1.0)) / 60
    r['records'] = n_records
    r['receipts'] = round(receipts_day * days)
    # 정보 확보율: 기존엔 폐기·재고 대부분 기록 안 됨(10~30%), 앱은 기록된 사건 = 말한 것 전부(단, 귀찮아서 빼먹는 비율 10~30%)
    r['coverage_base'] = T(0.1, 0.2, 0.3)
    r['coverage_tool'] = 1 - T(0.1, 0.2, 0.3) * (1.4 if parser == 'rule' else 1.0)
    return r

def run(label, **kw):
    rows = [week(**kw) for _ in range(N)]
    q = lambda k, p: sorted(x[k] for x in rows)[int(p * (N - 1))]
    out = {}
    for k in ['owner_base_min', 'owner_tool_min', 'staff_base_min', 'staff_tool_min', 'coverage_base', 'coverage_tool']:
        out[k] = [round(q(k, 0.1), 2), round(st.median(x[k] for x in rows), 2), round(q(k, 0.9), 2)]
    d_owner = sorted(x['owner_base_min'] - x['owner_tool_min'] for x in rows)
    d_staff = sorted(x['staff_base_min'] - x['staff_tool_min'] for x in rows)
    out['owner_saved_min'] = [round(d_owner[int(0.1 * N)], 1), round(st.median(d_owner), 1), round(d_owner[int(0.9 * N)], 1)]
    out['staff_saved_min'] = [round(d_staff[int(0.1 * N)], 1), round(st.median(d_staff), 1), round(d_staff[int(0.9 * N)], 1)]
    out['p_owner_worse'] = round(sum(1 for d in d_owner if d < 0) / N, 3)
    out['records_med'] = st.median(x['records'] for x in rows)
    return label, out

results = dict([
    run('A 지금(규칙 해석기, 사장 혼자 기록)', parser='rule', voice_share=0.4, staff_can_use=False),
    run('B 지금 + AI 해석기(가정)', parser='ai', voice_share=0.5, staff_can_use=False),
    run('C B + 직원 계정(단계 2)', parser='ai', voice_share=0.5, staff_can_use=True),
    run('D C + 발주 제안 + 영수증 묶음 내보내기', parser='ai', voice_share=0.5, staff_can_use=True, order_cut=0.5, receipt_cut=0.6),
])
# 민감도: 사장 절감(중앙)에 가장 크게 움직이는 가정
print('--- 민감도 (C 기준, 사장 절감 중앙값) ---')
import statistics as _st
for name, kw in [('발주 준비 0% 줄임', dict(order_cut=0.0)), ('발주 준비 50% 줄임', dict(order_cut=0.5)), ('묶어 말하기 1건/회', dict(bundle=1.0)), ('묶어 말하기 3건/회', dict(bundle=3.0)), ('음성 0%', dict(voice_share=0.0)), ('음성 80%', dict(voice_share=0.8))]:
    base = dict(parser='ai', voice_share=0.5, staff_can_use=True); base.update(kw)
    rows=[week(**base) for _ in range(4000)]
    print(f"{name:14}: 사장 {_st.median(r['owner_base_min']-r['owner_tool_min'] for r in rows):6.1f}분/주 · 직원 {_st.median(r['staff_base_min']-r['staff_tool_min'] for r in rows):6.1f}분/주")
print(json.dumps(results, ensure_ascii=False, indent=1))

# 한 건 기록 시간만 따로 (장면 비교)
for parser in ['rule', 'ai']:
    for style in ['clean', 'rough', 'de']:
        xs = sorted(tool_record('waste', style, parser, 0.5) for _ in range(N))
        print(f'한 건 기록 {parser:4} {style:5}: 중앙 {st.median(xs):.1f}s  (10~90%: {xs[N//10]:.1f}~{xs[9*N//10]:.1f}s)')
