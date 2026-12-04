"""Optional UI smoke test: python -m backend.tests.browser_smoke (Playwright + Chromium)."""
import os, subprocess, sys, time
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
port=8765;url=f'http://127.0.0.1:{port}'
server=subprocess.Popen([sys.executable,'-m','uvicorn','backend.app.main:app','--host','127.0.0.1','--port',str(port)],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try:
            if httpx.get(url+'/api/health').status_code==200:break
        except httpx.HTTPError:pass
        time.sleep(.1)
    else:raise RuntimeError('Server did not start')
    with sync_playwright() as p:
        binary=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
        browser=p.chromium.launch(executable_path=binary,headless=True,args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        bridge='--bridge' in sys.argv
        if bridge:
            # The sandbox browser blocks all navigation. Keep the real UI DOM and JS,
            # with a test transport forwarding requests to the actual running ASGI server.
            def forward(path, opts):
                resp=httpx.request(opts.get('method','GET'),url+path,content=opts.get('body'),headers=opts.get('headers',{}))
                return {'status':resp.status_code,'data':resp.json()}
            page.expose_function('apiBridge',forward)
            page.evaluate("""() => {const store={}; Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}}});window.fetch=async(path,opts={})=>{const x=await window.apiBridge(path,opts);return {ok:x.status>=200&&x.status<300,json:async()=>x.data};};}""")
            html=(ROOT/'frontend/index.html').read_text(encoding='utf-8').replace('<link rel="stylesheet" href="/style.css">','<style>'+(ROOT/'frontend/style.css').read_text(encoding='utf-8')+'</style>').replace('<script type="module" src="/app.js"></script>','')
            js=(ROOT/'frontend/app.js').read_text(encoding='utf-8')
            def open_ui():
                page.set_content(html)
                page.add_script_tag(content='(()=>{'+js+'})()')
        else:
            def open_ui():page.goto(url) if page.url!=url+'/' else page.reload()
        open_ui();page.locator('#calculate').wait_for();assert page.locator('.timeline').inner_text().index('Аудиоархив')<page.locator('.timeline').inner_text().index('Зал домбры')
        page.screenshot(path=str(ROOT/'docs/preview.png'),full_page=True)
        page.locator('#budget').fill('40');page.locator('#calculate').click();page.wait_for_function("document.querySelector('.metric strong').textContent==='1'");assert '10:25' in page.locator('.timeline').inner_text()
        page.locator('#budget').fill('-1');page.locator('#calculate').click();page.locator('#error [role=alert]').wait_for();assert '10:25' in page.locator('.timeline').inner_text()
        page.locator('[data-scenario=ticket]').click();page.locator('#ticket-start').wait_for();assert '5 мин' in page.locator('.notice').last.inner_text()
        page.locator('#budget').fill('95');page.locator('#calculate').click();page.wait_for_function("document.querySelector('.metric strong').textContent==='2'")
        page.locator('#actual-end').fill('10:26');page.locator('#complete').click();page.locator('#waive').wait_for();assert 'опоздание 1 мин' in page.locator('.notice.error').inner_text();assert '10:26' in page.locator('.timeline').inner_text()
        page.screenshot(path=str(ROOT/'docs/preview-late.png'),full_page=True)
        page.locator('#waive').click();page.wait_for_function("document.querySelector('#waive')===null");assert '10:56' in page.locator('.timeline').inner_text()
        open_ui();page.locator('#calculate').wait_for();assert '10:26' in page.locator('.timeline').inner_text() and '10:56' in page.locator('.timeline').inner_text()
        assert page.locator('#start').is_disabled(), 'start must remain locked after completed visit'
        page.locator('[data-page=places]').click();assert page.locator('.place-card').count()==4
        page.locator('[data-page=analytics]').click();page.locator('#export').wait_for();assert page.locator('#analytics-body tbody tr').count()==36
        if not bridge:
            with page.expect_download() as download:page.locator('#export').click()
            assert download.value.suggested_filename=='comparison.csv'
        else:
            page.evaluate("window.exported='';const original=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){window.exported=this.download;}");page.locator('#export').click();assert page.evaluate('window.exported')=='comparison.csv'
        page.locator('[data-experiment="map_03/original"]').first.click();page.locator('#calculate').wait_for();assert 'map_03/original' in page.locator('aside').inner_text();assert 'Площадка T' in page.locator('.timeline').inner_text();page.locator('[data-scenario=basic]').click();page.locator('#calculate').wait_for();page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(ROOT/'docs/preview-mobile.png'),full_page=True);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors
        browser.close();print('PASS: Chromium UI smoke ('+('bridge' if bridge else 'HTTP')+'), basic/invalid/ticket/replan/consent/reload/catalog/analytics/export/mobile')
finally:server.terminate();server.wait(timeout=5)
