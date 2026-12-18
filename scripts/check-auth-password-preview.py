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
HTML = """<form><button type=button id=passwordMethod>Password</button><div id=passwordPanel hidden><input id=password type=password autocomplete=current-password>
<button type=button aria-controls=password>Show</button></div>
<button type=button id=signup>Create an account</button></form>
<script>
const input = document.querySelector('input'), toggle=document.querySelector('[aria-controls]');
toggle.onclick=()=>{ input.type=input.type==='password'?'text':'password'; toggle.textContent=input.type==='password'?'Show':'Hide'; CORRUPT };
document.cookie='tidelight-theme=dark; Path=/; SameSite=Lax; Max-Age=31536000';
document.cookie='tidelight-timezone=UTC; Path=/; SameSite=Lax; Max-Age=31536000';
STARTUP
document.documentElement.dataset.experience='mini';
document.querySelector('#passwordMethod').onclick=()=>{document.querySelector('#passwordPanel').hidden=false;};
document.querySelector('#signup').onclick=()=>{document.querySelector('#passwordPanel').hidden=false;input.type='password';input.autocomplete='new-password';toggle.textContent='Show';};
</script>"""
COUNTERS = ('submit','bootTheme','bootTimezone','cookieUnknown','cookieLate','clientStorage','actualPersistence','deniedMethod','responsePolicy','navigation')
INIT = """() => {
  const counters={submit:0,bootTheme:0,bootTimezone:0,cookieUnknown:0,cookieLate:0,clientStorage:0};
  let sealed=false;
  window.addEventListener('submit',e=>{counters.submit++;e.preventDefault();e.stopImmediatePropagation();},true);
  for(const name of ['setItem','removeItem','clear']) Storage.prototype[name]=function(){counters.clientStorage++;};
  const descriptor=Object.getOwnPropertyDescriptor(Document.prototype,'cookie');
  if(!descriptor?.configurable || typeof descriptor.get!=='function' || typeof descriptor.set!=='function') throw Error('document-cookie-guard');
  const blockCookie=function(value){
    const theme=value==='tidelight-theme=dark; Path=/; SameSite=Lax; Max-Age=31536000'
      || value==='tidelight-theme=white; Path=/; SameSite=Lax; Max-Age=31536000';
    const tz=value==='tidelight-timezone=UTC; Path=/; SameSite=Lax; Max-Age=31536000';
    if(!theme&&!tz)counters.cookieUnknown++;
    else if(sealed || document.documentElement?.hasAttribute('data-experience'))counters.cookieLate++;
    else if(theme)counters.bootTheme++;
    else counters.bootTimezone++;
    // Never forward any value to the browser cookie setter.
  };
  const guardedCookie={get:descriptor.get,set:blockCookie,enumerable:descriptor.enumerable,configurable:false};
  Object.defineProperty(Document.prototype,'cookie',guardedCookie);
  Object.defineProperty(document,'cookie',guardedCookie);
  if(Object.getOwnPropertyDescriptor(Document.prototype,'cookie')?.set!==blockCookie ||
     Object.getOwnPropertyDescriptor(document,'cookie')?.set!==blockCookie) throw Error('document-cookie-guard');
  if ('cookieStore' in window) {
    const api=window.cookieStore;
    if (!api || typeof api.set!=='function' || typeof api.delete!=='function') throw Error('cookie-store-guard');
    for (const method of ['set','delete']) {
      const block=()=>{counters.cookieUnknown++;return Promise.resolve();};
      const proto=Object.getPrototypeOf(api);
      let owner=proto;
      while(owner && !Object.hasOwn(owner,method)) owner=Object.getPrototypeOf(owner);
      if(!owner || !Object.getOwnPropertyDescriptor(owner,method)?.configurable) throw Error('cookie-store-guard');
      const guardedMethod={value:block,configurable:false,writable:false};
      Object.defineProperty(owner,method,guardedMethod);
      Object.defineProperty(api,method,guardedMethod);
      if (api[method]!==block || proto[method]!==block) throw Error('cookie-store-guard');
    }
  }
  Object.defineProperty(window,'qa',{value:Object.freeze({snapshot:()=>({...counters}),seal:()=>{sealed=true;}})});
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

class ProofFailure(RuntimeError):
    def __init__(self, stage, counters=None):
        super().__init__(stage)
        self.counters={k:(counters or {}).get(k,0) for k in COUNTERS}

def exercise(browser,width,live=False,damage='',invoke_init=True,startup=''):
    stage='context'
    counts={}
    try:
        with browser.new_context(viewport={'width':width,'height':900},service_workers='block',accept_downloads=False,timezone_id='UTC') as c:
            deny, response_guard = [], []
            fixture_url='https://example.test/login'
            def route(r):
                req=r.request
                if not live and req.method=='GET' and req.url==fixture_url:
                    return r.fulfill(status=200,content_type='text/html',body=HTML.replace('CORRUPT',damage).replace('STARTUP',startup))
                if not live or not approved(req.method,req.url):
                    if req.method not in ('GET','HEAD'): deny.append(True)
                    return r.abort()
                try:
                    response=r.fetch(max_redirects=0,max_retries=0,timeout=8000)
                    try:
                        if 300 <= response.status < 400 or 'set-cookie' in response.headers:
                            response_guard.append(True)
                            return r.abort()
                        r.fulfill(response=response)
                    finally: response.dispose()
                except Exception:
                    response_guard.append(True)
                    r.abort()
            c.route('**/*',route)
            c.route_web_socket('**/*',lambda ws: ws.close())
            c.add_init_script(f'({INIT})()' if invoke_init else INIT)
            p=c.new_page()
            stage='document-response'
            target=URL if live else fixture_url
            response=p.goto(target,wait_until='domcontentloaded',timeout=15000)
            assert response and response.status==200 and p.url==target and not response_guard
            stage='init-guard'
            assert p.evaluate("typeof window.qa?.snapshot === 'function' && typeof window.qa?.seal === 'function'")
            stage='hydration-mini'
            expect(p.locator('html')).to_have_attribute('data-experience','mini',timeout=12000)
            p.evaluate('window.qa.seal()')
            for mode in ('signin','signup'):
                stage=mode+'-method'
                field=p.locator('#password')
                if mode=='signup':
                    p.get_by_role('button',name='Create an account',exact=True).filter(visible=True).click()
                elif not field.is_visible():
                    p.get_by_role('button',name='Password',exact=True).filter(visible=True).click()
                expect(field).to_be_visible()
                expect(field).to_have_attribute('autocomplete','current-password' if mode=='signin' else 'new-password')
                expect(field).to_have_attribute('type','password')
                stage=mode+'-geometry'
                control=p.locator('button[aria-controls="password"]').filter(visible=True)
                expect(control).to_have_count(1)
                expect(control).to_have_attribute('type','button')
                assert control.evaluate('(e)=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth;}')
                field.fill(FIXTURE)
                identity=field.element_handle()
                stage=mode+'-tab'
                field.focus()
                p.keyboard.press('Tab')
                expect(control).to_be_focused()
                for key,kind,label in [('Space','text','Show'),('Enter','password','Hide')]:
                    stage=mode+'-'+key.lower()
                    expect(control).to_be_focused()
                    p.keyboard.press(key)
                    expect(field).to_have_attribute('type',kind,timeout=1250)
                    expect(control).to_have_text(re.compile(r'^'+('Hide' if label=='Show' else 'Show')+r'\b'))
                    expect(control).to_be_focused()
                    assert field.input_value()==FIXTURE
                    assert p.evaluate("(el)=>el===document.querySelector('#password')",identity)
                field.fill('')
            counts=p.evaluate('window.qa.snapshot()')
            counts.update({
                'actualPersistence':len(c.cookies())+p.evaluate('localStorage.length + sessionStorage.length'),
                'deniedMethod':len(deny),'responsePolicy':len(response_guard),'navigation':int(p.url!=target),
            })
            stage='bootstrap-counts'
            assert counts['bootTheme']==1 and counts['bootTimezone']==1
            for key in ('submit','cookieUnknown','cookieLate','clientStorage','actualPersistence','deniedMethod','responsePolicy','navigation'):
                stage='final-'+key
                assert counts[key]==0
    except Exception:
        raise ProofFailure(stage,counts) from None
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
            except ProofFailure as e:
                print(json.dumps({"mode":"live" if live else "synthetic","width":width,"stage":str(e),"counters":e.counters},sort_keys=True),flush=True)
                raise RuntimeError('exact-acceptance-failed') from None
        if not live:
            for opts,stage in [
                ({"damage":"input.value='';"},'signin-space'),
                ({"invoke_init":False},'init-guard'),
                ({"startup":"document.cookie='auth-token=synthetic';"},'final-cookieUnknown'),
                ({"startup":"document.cookie='tidelight-theme=purple; Path=/; SameSite=Lax; Max-Age=31536000';"},'final-cookieUnknown'),
                ({"startup":"document.cookie='tidelight-theme=dark; Path=/; SameSite=Lax; Max-Age=31536000\\n';"},'final-cookieUnknown'),
                ({"startup":"document.cookie='tidelight-theme=dark; Path=/; SameSite=Lax; Max-Age=31536000';"},'bootstrap-counts'),
                ({"startup":"document.documentElement.dataset.experience='pro'; document.cookie='tidelight-theme=white; Path=/; SameSite=Lax; Max-Age=31536000';"},'final-cookieLate'),
                ({"startup":"document.cookie='tidelight-theme=dark; Path=/; SameSite=None; Max-Age=31536000';"},'final-cookieUnknown'),
                ({"damage":"document.cookie='tidelight-theme=white; Path=/; SameSite=Lax; Max-Age=31536000';"},'final-cookieLate'),
                ({"damage":"Reflect.apply(Object.getOwnPropertyDescriptor(Document.prototype,'cookie').set,document,['auth-token=synthetic']);"},'final-cookieUnknown'),
                ({"damage":"localStorage.setItem('synthetic-test','value');"},'final-clientStorage'),
                ({"damage":"input.form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));"},'final-submit'),
            ]:
                try: exercise(b,390,**opts)
                except ProofFailure as e:
                    if str(e)!=stage: raise RuntimeError('synthetic-negative-unexpected-'+str(e)) from None
                else: raise RuntimeError('negative-fixture-passed')
        print(('live-exact '+HEAD+' dpl_F1fkVRqqQnD7v2ATSdhdRoaWrWaw' if live else 'offline synthetic clean + corrupt rejection')+'; 390/1366; sign-in + signup')
if __name__=='__main__':main()
