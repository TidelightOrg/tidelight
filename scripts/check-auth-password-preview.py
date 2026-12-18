import json, re, sys
from urllib.parse import urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener
from shutil import which
from playwright.sync_api import expect, sync_playwright
HOST = 'tidelight-533sbw1dh-tidelight-latest.vercel.app'
URL = f'https://{HOST}/login'
HEAD = '34eaa0e863d0b7098159d1e6d39c264ed90343b0'
INSPECTOR = 'https://vercel.com/tidelight-latest/tidelight/F1fkVRqqQnD7v2ATSdhdRoaWrWaw'
FIXTURE = 'synthetic-fixture-only'
HTML = """<form><input id=password type=password autocomplete=current-password>
<button type=button aria-controls=password>Show</button>
<button type=button id=signup>Create an account</button></form>
<script>
const input = document.querySelector('input'), toggle=document.querySelector('[aria-controls]');
toggle.onclick=()=>{ input.type=input.type==='password'?'text':'password'; toggle.textContent=input.type==='password'?'Show':'Hide'; CORRUPT };
document.querySelector('#signup').onclick=()=>{input.type='password';input.autocomplete='new-password';toggle.textContent='Show';};
</script>"""
INIT = """() => {
  window.qa = { submits: 0, storage: 0 };
  window.addEventListener('submit', e => { window.qa.submits++; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  for (const name of ['setItem','removeItem','clear']) Storage.prototype[name]=function(){window.qa.storage++;};
  const getter=Object.getOwnPropertyDescriptor(Document.prototype,'cookie').get;
  Object.defineProperty(document,'cookie',{get:()=>getter.call(document),set:()=>{window.qa.storage++;}});
}"""
def approved(method, url):
    p=urlsplit(url)
    return method in ('GET','HEAD') and p.scheme=='https' and p.netloc==HOST and not p.fragment and not p.query and (
      p.path=='/login' or (bool(re.fullmatch(r'/_next/static/[A-Za-z0-9_./-]{1,512}',p.path)) and
      all(x not in ('','.','..') for x in p.path.split('/')[3:])))
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs): return None

def status_check():
    u = f'https://api.github.com/repos/TidelightOrg/tidelight/commits/{HEAD}/status'
    with build_opener(NoRedirect()).open(Request(u,headers={'Accept':'application/vnd.github+json'}),timeout=8) as response:
        body = response.read(65537)
        assert response.status == 200 and len(body) <= 65536
    obj = json.loads(body)
    assert obj['sha'] == HEAD and any(x.get('context') == 'Vercel – tidelight' and x.get('state') == 'success'
      and x.get('target_url') == INSPECTOR for x in obj.get('statuses',[]))

def exercise(browser,width,live=False,damage=''):
    with browser.new_context(viewport={'width':width,'height':900},service_workers='block',accept_downloads=False) as c:
        deny=[]
        def route(r):
            req=r.request
            if not live or not approved(req.method,req.url):
                if req.method not in ('GET','HEAD'): deny.append(req.method)
                return r.abort()
            response=r.fetch(max_redirects=0,max_retries=0,timeout=8000)
            try:
                if 300 <= response.status < 400 or 'set-cookie' in response.headers: raise AssertionError('Unexpected redirect or cookie write')
                r.fulfill(response=response)
            finally: response.dispose()
        c.route('**/*',route)
        c.route_web_socket('**/*',lambda ws: ws.close())
        c.add_init_script(INIT)
        p=c.new_page()
        if live:
            assert '--confirmed-exact-pin' in sys.argv, 'Verify exact preview host and SHA through Vercel first'
            response=p.goto(URL,wait_until='domcontentloaded',timeout=15000)
            assert response.status==200 and p.url==URL
            expect(p.locator('html')).to_have_attribute('data-experience','mini',timeout=12000)
        else:
            p.evaluate(INIT)
            p.set_content(HTML.replace('CORRUPT',damage))
        for mode in ('current-password','new-password'):
            if mode=='new-password': p.get_by_role('button',name='Create an account',exact=True).click()
            field=p.locator('#password')
            if not field.count(): p.get_by_role('button',name='Password',exact=True).click()
            expect(field).to_have_attribute('autocomplete',mode)
            expect(field).to_have_attribute('type','password')
            control=p.locator('button[aria-controls="password"]')
            expect(control.filter(visible=True)).to_have_count(1)
            expect(control).to_have_attribute('type','button')
            assert control.evaluate('(e)=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth;}'),'Toggle outside viewport'
            field.fill(FIXTURE)
            identity=field.element_handle()
            field.focus()
            p.keyboard.press('Tab')
            for key,kind,label in [('Space','text','Hide'),('Enter','password','Show')]:
                expect(control).to_be_focused()
                p.keyboard.press(key)
                expect(field).to_have_attribute('type',kind,timeout=1250)
                expect(p.get_by_role('button',name=re.compile(r'^'+label+r'\b'))).to_be_focused()
                assert field.input_value()==FIXTURE,'Input value changed'
                assert p.evaluate("(el)=>el===document.querySelector('#password')",identity),'Input replaced'
            field.fill('')
        assert p.evaluate('window.qa.submits')==0 and not deny, 'Submission or write request occurred'
        assert p.evaluate('window.qa.storage')==0, 'Storage write attempted'
        if live: assert p.evaluate('localStorage.length===0 && sessionStorage.length===0'), 'Storage changed'
        if live: assert p.url==URL and not c.cookies(), 'Unexpected navigation or cookie'
def main():
    live='--live-exact' in sys.argv
    if live:
        assert '--confirmed-exact-pin' in sys.argv
        try: status_check()
        except Exception: raise RuntimeError('exact-pin-status') from None
    chrome=which('google-chrome') or which('chromium')
    if not chrome: raise RuntimeError('chrome-unavailable')
    with sync_playwright() as pw, pw.chromium.launch(executable_path=chrome,args=['--disable-dev-shm-usage']) as b:
        for width in (390,1366):
            try: exercise(b,width,live)
            except Exception: raise RuntimeError(('live' if live else 'synthetic')+'-acceptance-'+str(width)) from None
        if not live:
            try: exercise(b,390,damage="input.value='';")
            except AssertionError as e:
                if str(e)!='Input value changed': raise
            else: raise AssertionError('Broken fixture passed')
        print(('live-exact '+HEAD+' dpl_F1fkVRqqQnD7v2ATSdhdRoaWrWaw' if live else 'offline synthetic clean + corrupt rejection')+'; 390/1366; sign-in + signup')
if __name__=='__main__':main()
