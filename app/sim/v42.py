"""
v4.2 백테스트: '매니저 업무 목록' 모델.
가게 1곳 = 사장 1 + 직원 2~3, 주 6일, 독일 소형 카페·식당. 한 주를 N번 뽑는다.

업무마다 다음을 넣는다.
  - 기존 방식(종이·WhatsApp·엑셀·기억): 사장 분/주, 직원 분/주 (가정, 범위)
  - 앱 사용 시: 사장 분/주, 직원 분/주 (조작 수는 앱에서 잰 값 기반, 나머지는 가정)
  - 채택률: 그 주에 실제로 앱으로 했을 확률 (안 하면 기존 방식 그대로)
  - 모드: 앱 이전·이후에 누가 하는가 (owner=사장이 직접, approve=직원·앱이 하고 사장은 확인만, staff=직원, tool=앱, none=안 함)
  - 끼어들기: 사장이 하루에 불려 가는 횟수 중 이 업무 때문인 것 (에너지 지표)
  - 기억 짐: 사장이 머릿속에 들고 있는 '열린 일' 수 (에너지 지표)
버전:
  v0   = 앱 없음
  v3.2 = 인박스·확인 카드·세금 루프·메뉴 원가 (직원 계정 없음, 발주 제안 없음)
  v4.2 = + 하루 리듬(오픈·교대·마감, 온도·근무·현금 초안), 이름 칩(직원 기록), 발주 제안,
         팀 아이디어, 리뷰 답글, 주간 게시물, 가게 신문
"""
import random, statistics as st, json, sys
N = int(sys.argv[1]) if len(sys.argv) > 1 else 20_000
T = lambda a, m, b: random.triangular(a, b, m)

# 업무: (이름, 매니저 업무인가, 기존 {사장, 직원, 끼어들기/일, 기억}, v3.2 효과, v4.2 효과)
# 효과 = dict(owner=(a,m,b) 앱 사용 시 사장 분, staff=(a,m,b), adopt=(a,m,b), mode, irq_cut, mem_cut)
TASKS = [
 # --- 매일 현장 운영 ---
 ('오픈·마감 체크와 냉장 온도 기록', True,
  dict(owner=(25, 40, 60), staff=(20, 35, 50), irq=(0.5, 1, 2), mem=1, mode='owner'),
  None,
  dict(owner=(5, 8, 12), staff=(35, 45, 60), adopt=(0.55, 0.75, 0.9), mode='staff', irq_cut=0.6, mem_cut=0.8)),
 ('근무 시작·끝 기록과 주간 정리 (MiLoG)', True,
  dict(owner=(30, 45, 75), staff=(5, 10, 15), irq=(0.2, 0.4, 0.8), mem=1, mode='owner'),
  None,
  dict(owner=(8, 12, 20), staff=(6, 10, 15), adopt=(0.5, 0.7, 0.85), mode='approve', irq_cut=0.5, mem_cut=0.7)),
 ('현금 마감·현금출납 기록', True,
  dict(owner=(60, 80, 105), staff=(0, 10, 20), irq=(0.1, 0.2, 0.4), mem=1, mode='owner'),
  None,
  dict(owner=(45, 60, 80), staff=(10, 20, 30), adopt=(0.6, 0.75, 0.9), mode='approve', irq_cut=0.3, mem_cut=0.5)),
 ('재고 확인·발주 준비·발주 메시지', True,
  dict(owner=(50, 75, 110), staff=(10, 15, 25), irq=(1, 2, 3), mem=2, mode='owner'),
  dict(owner=(45, 65, 95), staff=(10, 15, 25), adopt=(0.4, 0.6, 0.8), mode='owner', irq_cut=0.1, mem_cut=0.2),
  dict(owner=(20, 30, 45), staff=(15, 20, 30), adopt=(0.5, 0.7, 0.85), mode='approve', irq_cut=0.55, mem_cut=0.6)),
 ('교대 인수인계·전달', True,
  dict(owner=(25, 45, 70), staff=(30, 45, 60), irq=(1.5, 2.5, 4), mem=2, mode='owner'),
  dict(owner=(30, 45, 65), staff=(30, 45, 60), adopt=(0.3, 0.5, 0.7), mode='owner', irq_cut=0.1, mem_cut=0.2),
  dict(owner=(5, 10, 18), staff=(25, 35, 50), adopt=(0.5, 0.7, 0.85), mode='staff', irq_cut=0.55, mem_cut=0.6)),
 ('납품 검수·영수증 정리', True,
  dict(owner=(60, 90, 130), staff=(10, 20, 30), irq=(0.3, 0.6, 1), mem=1, mode='owner'),
  dict(owner=(40, 60, 90), staff=(10, 20, 30), adopt=(0.5, 0.7, 0.85), mode='owner', irq_cut=0.1, mem_cut=0.4),
  dict(owner=(35, 55, 80), staff=(15, 25, 35), adopt=(0.5, 0.7, 0.85), mode='approve', irq_cut=0.3, mem_cut=0.5)),
 ('폐기 파악·원인 찾기', True,
  dict(owner=(5, 15, 30), staff=(0, 5, 10), irq=(0.2, 0.4, 0.8), mem=1, mode='none'),
  dict(owner=(15, 25, 40), staff=(0, 5, 10), adopt=(0.4, 0.6, 0.8), mode='owner', irq_cut=0.0, mem_cut=0.3),
  dict(owner=(5, 10, 15), staff=(8, 12, 20), adopt=(0.5, 0.7, 0.85), mode='staff', irq_cut=0.3, mem_cut=0.6)),
 # --- 주간·월간 관리 ---
 ('메뉴 원가·가격 점검', True,
  dict(owner=(10, 25, 45), staff=(0, 0, 0), irq=(0, 0, 0), mem=1, mode='owner'),
  dict(owner=(8, 12, 20), staff=(0, 0, 0), adopt=(0.6, 0.8, 0.9), mode='tool', irq_cut=0, mem_cut=0.6),
  dict(owner=(6, 10, 15), staff=(0, 0, 0), adopt=(0.6, 0.8, 0.9), mode='tool', irq_cut=0, mem_cut=0.7)),
 ('세금·관청 기한 챙기기', False,
  dict(owner=(25, 35, 50), staff=(0, 0, 0), irq=(0, 0, 0), mem=3, mode='owner'),
  dict(owner=(10, 15, 25), staff=(0, 0, 0), adopt=(0.6, 0.8, 0.9), mode='tool', irq_cut=0, mem_cut=0.7),
  dict(owner=(10, 15, 25), staff=(0, 0, 0), adopt=(0.6, 0.8, 0.9), mode='tool', irq_cut=0, mem_cut=0.7)),
 ('손님 리뷰 확인·답글', True,
  dict(owner=(20, 40, 70), staff=(0, 0, 0), irq=(0, 0, 0), mem=1, mode='owner'),
  None,
  dict(owner=(10, 15, 25), staff=(0, 0, 0), adopt=(0.5, 0.7, 0.85), mode='approve', irq_cut=0, mem_cut=0.6)),
 ('인스타 게시물 (거리 찾기·사진·글)', True,
  dict(owner=(90, 150, 240), staff=(0, 10, 30), irq=(0, 0, 0), mem=1, mode='owner'),
  None,
  dict(owner=(60, 95, 150), staff=(0, 10, 30), adopt=(0.4, 0.6, 0.8), mode='approve', irq_cut=0, mem_cut=0.5)),
 ('바깥 흐름 파악 (시세·규칙·트렌드)', False,
  dict(owner=(0, 20, 45), staff=(0, 0, 0), irq=(0, 0, 0), mem=1, mode='none'),
  None,
  dict(owner=(3, 5, 10), staff=(0, 0, 0), adopt=(0.5, 0.7, 0.9), mode='tool', irq_cut=0, mem_cut=0.5)),
 ('직원 의견 듣기·개선 시험', True,
  dict(owner=(0, 15, 30), staff=(0, 5, 15), irq=(0.2, 0.4, 0.8), mem=1, mode='none'),
  None,
  dict(owner=(8, 12, 20), staff=(3, 6, 10), adopt=(0.4, 0.6, 0.8), mode='staff', irq_cut=0.4, mem_cut=0.5)),
 # --- 앱이 아직 손대지 않는 매니저 업무 ---
 ('근무표 짜기·결근 대체', True,
  dict(owner=(60, 90, 150), staff=(10, 20, 30), irq=(0.5, 1, 2), mem=2, mode='owner'), None, None),
 ('직원 교육·새 직원 적응', True,
  dict(owner=(30, 60, 120), staff=(30, 60, 90), irq=(1, 1.5, 3), mem=1, mode='owner'), None, None),
 ('급여 준비·세무사에 근무시간 넘기기', True,
  dict(owner=(20, 35, 60), staff=(0, 0, 0), irq=(0, 0, 0), mem=1, mode='owner'),
  None,
  dict(owner=(14, 25, 45), staff=(0, 0, 0), adopt=(0.5, 0.7, 0.85), mode='owner', irq_cut=0, mem_cut=0.2)),
 ('공급업체 전화·협상', True,
  dict(owner=(20, 35, 60), staff=(0, 0, 0), irq=(0, 0, 0), mem=1, mode='owner'), None, None),
 ('현장 손님 문제·직원 갈등', True,
  dict(owner=(30, 50, 90), staff=(10, 20, 30), irq=(0.5, 1, 2), mem=1, mode='owner'), None, None),
]

APP_OVERHEAD = {  # 앱 자체에 드는 시간 (사장: 아침 홈 훑기·승인, 직원: 폰 꺼내기·이름 칩)
 'v0': (0, 0, 0), 'v3.2': (20, 30, 45), 'v4.2': (20, 30, 45)}
STAFF_OVERHEAD = {'v0': (0, 0, 0), 'v3.2': (0, 0, 0), 'v4.2': (10, 15, 25)}
BASE_IRQ_OTHER = (3, 5, 8)   # 매니저 업무와 무관한 끼어들기/일 (손님, 전화 등)

def tri(r): return T(*r)

def week(version, learn=1.0):
    """learn: 첫 주 0.6 → 8주 이후 1.0 (채택률에 곱함)"""
    o = s = 0.0; irq = tri(BASE_IRQ_OTHER); mem = 0.0
    mgr_base = mgr_owner = 0.0
    by = {}
    modes = {}
    for name, is_mgr, base, e32, e42 in TASKS:
        bo, bs = tri(base['owner']), tri(base['staff'])
        bi = tri(base['irq']); bm = base['mem']
        eff = {'v0': None, 'v3.2': e32, 'v4.2': e42}[version]
        if version == 'v4.2' and e42 is None: eff = e32
        if eff and random.random() < min(1, tri(eff['adopt']) * learn):
            to, ts = tri(eff['owner']), tri(eff['staff'])
            ti = bi * (1 - eff['irq_cut']); tm = bm * (1 - eff['mem_cut'])
            mode = eff['mode']
        else:
            to, ts, ti, tm, mode = bo, bs, bi, bm, base['mode']
        o += to; s += ts; irq += ti; mem += tm
        by[name] = (bo, to, bs, ts)
        modes[name] = mode
        if is_mgr: mgr_base += bo; mgr_owner += to
    o += tri(APP_OVERHEAD[version]); s += tri(STAFF_OVERHEAD[version])
    return dict(owner=o, staff=s, irq=irq, mem=mem, mgr_base=mgr_base, mgr_owner=mgr_owner, by=by, modes=modes)

def q(xs, p): xs = sorted(xs); return xs[int(p * (len(xs) - 1))]
def band(xs, f=1): return [round(q(xs, .1) / f, 1), round(st.median(xs) / f, 1), round(q(xs, .9) / f, 1)]

def run(version, learn=1.0, seed=11):
    random.seed(seed)
    return [week(version, learn) for _ in range(N)]

out = {}
base = run('v0')
for v in ['v3.2', 'v4.2']:
    rows = run(v)
    # 같은 seed끼리 짝지은 차이 (같은 가게·같은 주)
    d_o = [b['owner'] - r['owner'] for b, r in zip(base, rows)]
    d_s = [b['staff'] - r['staff'] for b, r in zip(base, rows)]
    out[v] = dict(
        owner_h=band([r['owner'] for r in rows], 60), staff_h=band([r['staff'] for r in rows], 60),
        owner_saved_h=band(d_o, 60), staff_saved_h=band(d_s, 60),
        p_owner_worse=round(sum(d < 0 for d in d_o) / N, 3),
        irq_day=band([r['irq'] for r in rows]), mem=band([r['mem'] for r in rows]),
        mgr_absorbed=band([1 - r['mgr_owner'] / r['mgr_base'] for r in rows]),
    )
out['v0'] = dict(owner_h=band([r['owner'] for r in base], 60), staff_h=band([r['staff'] for r in base], 60),
                 irq_day=band([r['irq'] for r in base]), mem=band([r['mem'] for r in base]))

# 첫 주(익숙해지기 전) — v4.2
r1 = run('v4.2', learn=0.6)
out['v4.2_week1_owner_saved_h'] = band([b['owner'] - r['owner'] for b, r in zip(base, r1)], 60)

# 업무별 사장 시간 (중앙값, 분/주)
rows42 = run('v4.2'); rows32 = run('v3.2')
per = []
for name, is_mgr, *_ in TASKS:
    per.append(dict(task=name, mgr=is_mgr,
        v0=round(st.median(r['by'][name][0] for r in base)),
        v32=round(st.median(r['by'][name][1] for r in rows32)),
        v42=round(st.median(r['by'][name][1] for r in rows42)),
        staff_v0=round(st.median(r['by'][name][2] for r in base)),
        staff_v42=round(st.median(r['by'][name][3] for r in rows42)),
        mode=max(set(r['modes'][name] for r in rows42[:2000]), key=lambda m: sum(1 for r in rows42[:2000] if r['modes'][name] == m))))
out['per_task'] = per

# 위임 지도: 매니저 업무 사장 시간 중 '사장이 직접' vs '확인만' vs '직원·앱'
def deleg(rows):
    tot = {'owner': 0, 'approve': 0, 'staff': 0, 'tool': 0, 'none': 0}
    for r in rows[:5000]:
        for name, is_mgr, *_ in TASKS:
            if is_mgr: tot[r['modes'][name]] += 1
    n = sum(tot.values()); return {k: round(v / n, 3) for k, v in tot.items()}
out['delegation'] = {'v0': deleg(base), 'v3.2': deleg(rows32), 'v4.2': deleg(rows42)}

# 매니저 대체 기준: 반일 매니저(Schichtleitung) 주 15~20시간의 '조율·기록' 몫
mgr_hours = [(b['mgr_base'] - r['mgr_owner']) / 60 for b, r in zip(base, rows42)]
out['mgr_hours_absorbed_v42'] = band(mgr_hours)
out['mgr_base_hours'] = band([b['mgr_base'] / 60 for b in base])

# 민감도: 사장 절감 중앙값을 가장 크게 움직이는 가정 (v4.2, 업무별 채택 0 ↔ 최대)
sens = []
for name, is_mgr, base_d, e32, e42 in TASKS:
    if not e42: continue
    gain = st.median(r['by'][name][0] - r['by'][name][1] for r in rows42) / 60
    sens.append((round(gain, 2), name))
out['top_levers_h'] = sorted(sens, reverse=True)[:6]
print(json.dumps(out, ensure_ascii=False, indent=1))
