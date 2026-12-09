# v4.2 모델에 '다음 지렛대' 가상 기능을 얹은 시나리오 (전부 가정)
import importlib.util, sys, json, statistics as st, random
sys.argv=['x','20000']
src=open('v42.py').read().split("out = {}")[0]
exec(src)
E5 = {
 '근무표 짜기·결근 대체': dict(owner=(20,30,45), staff=(15,20,30), adopt=(0.5,0.7,0.85), mode='approve', irq_cut=0.6, mem_cut=0.6),
 '직원 교육·새 직원 적응': dict(owner=(25,40,70), staff=(30,50,80), adopt=(0.4,0.6,0.8), mode='staff', irq_cut=0.4, mem_cut=0.3),
 '인스타 게시물 (거리 찾기·사진·글)': dict(owner=(30,50,80), staff=(10,20,30), adopt=(0.5,0.65,0.8), mode='approve', irq_cut=0, mem_cut=0.6),
 '현금 마감·현금출납 기록': dict(owner=(15,25,40), staff=(25,35,45), adopt=(0.6,0.75,0.9), mode='approve', irq_cut=0.5, mem_cut=0.7),
 '납품 검수·영수증 정리': dict(owner=(15,25,40), staff=(20,30,40), adopt=(0.5,0.7,0.85), mode='approve', irq_cut=0.5, mem_cut=0.7),
 '재고 확인·발주 준비·발주 메시지': dict(owner=(10,15,25), staff=(15,20,30), adopt=(0.55,0.75,0.9), mode='approve', irq_cut=0.7, mem_cut=0.8),
}
T2=[]
for name,m,b,e32,e42 in TASKS: T2.append((name,m,b,e32,E5.get(name,e42)))
TASKS[:]=T2
random.seed(11); base=[week('v0') for _ in range(N)]
random.seed(11); rows=[week('v4.2') for _ in range(N)]
d=[(b['owner']-r['owner'])/60 for b,r in zip(base,rows)]
ds=[(b['staff']-r['staff'])/60 for b,r in zip(base,rows)]
print('v5 owner_h', band([r['owner'] for r in rows],60), 'saved', band([x*60 for x in d],60), 'staff_saved', band([x*60 for x in ds],60))
print('irq', band([r['irq'] for r in rows]), 'mem', band([r['mem'] for r in rows]))
print('mgr absorbed share', band([1-r['mgr_owner']/r['mgr_base'] for r in rows]), 'hours', band([(b['mgr_base']-r['mgr_owner'])/60 for b,r in zip(base,rows)]))
