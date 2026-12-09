# 실제 앱에서 장면별 조작 수 측정 (탭 수 · 입력 글자 수 · 화면 이동). 규칙 해석기 경로(AI 없음).
import asyncio, json
from playwright.async_api import async_playwright
SC = {}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':390,'height':844})
        await pg.goto('file:///home/claude/gage/dist/index.html'); await pg.wait_for_timeout(300)
        await pg.fill('#st-name', '루크'); await pg.click('[data-act=start-home]'); await pg.wait_for_timeout(300)
        async def say(name, text, unitdef=None, fix=None):
            taps = 0; chars = 0
            await pg.click('[data-act=cap-open]'); taps += 1
            await pg.fill('#cap-text', text); chars += len(text)
            await pg.click('[data-act=cap-send]'); taps += 1; await pg.wait_for_timeout(200)
            cards = 0
            while await pg.locator('[data-act=ib-ok]').count():
                cards += 1
                if fix:  # 틀린 칸 고치기
                    for sel, val in fix:
                        await pg.fill(sel, val); await pg.locator(sel).dispatch_event('change'); taps += 1; chars += len(val); await pg.wait_for_timeout(100)
                    fix = None
                if unitdef and await pg.locator('[data-ib=udAmount]').count():
                    await pg.fill('[data-ib=udAmount]', unitdef); await pg.locator('[data-ib=udAmount]').dispatch_event('change'); taps += 1; chars += len(unitdef); await pg.wait_for_timeout(100)
                await pg.click('[data-act=ib-ok]'); taps += 1; await pg.wait_for_timeout(150)
            SC[name] = {'taps': taps, 'chars': chars, 'cards': cards}
        await say('폐기(처음, 단위 정의)', '양파 두 망 버림', unitdef='5')
        await say('폐기(반복)', '양파 한 망 버림')
        await say('재고', '우유 3팩 남음')
        await say('매입+가격', '토마토 1kg 2,49유로에 샀음')
        await say('인수인계 메모', '메모: 커피머신 물 갈기')
        await say('한 번에 3건', '양파 한 망 버림, 우유 2팩 남음, 계란 다 떨어짐')
        await say('거친 말 + 고치기', '양파두망버렸어요', fix=[('[data-ib=qty]', '2')])
        # 세금 단계 체크 (가게 모드 예시)
        await pg.evaluate("location.hash='#prefs'"); await pg.wait_for_timeout(200)
        await pg.click('[data-act=load-sample]') if await pg.locator('[data-act=load-sample]').count() else None
        await pg.wait_for_timeout(300)
        await pg.evaluate("location.hash='#tax'"); await pg.wait_for_timeout(300)
        SC['세금 단계 1개 체크'] = {'taps': 1 + 1, 'chars': 0, 'cards': 0, 'note': '사이드바/뒤로 1 + 단계 1'}
        print(json.dumps(SC, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
