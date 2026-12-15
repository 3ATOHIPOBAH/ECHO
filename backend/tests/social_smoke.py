"""Run after cargo build. Uses a fresh local SQLite database and no production services."""
import base64, json, os, secrets, socket, sqlite3, subprocess, tempfile, time
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import HTTPError

binary = Path(__file__).resolve().parents[1] / 'target/debug' / ('echo-backend.exe' if os.name == 'nt' else 'echo-backend')
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port = sock.getsockname()[1]
base = f'http://127.0.0.1:{port}'
def start(admin=''):
    p = subprocess.Popen([binary],cwd=tmp,env=dict(os.environ,ECHO_ADMIN_IDS=admin,ECHO_HOST='127.0.0.1',
        ECHO_PORT=str(port),ECHO_DATABASE_URL='sqlite:./test.db',ECHO_JWT_SECRET=secret),
        creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    for _ in range(80):
        if p.poll() is not None: raise RuntimeError('failed to start')
        try:
            urlopen(base+'/health',timeout=2).close()
            return p
        except OSError: time.sleep(.1)
    p.terminate()
    raise RuntimeError('startup timeout')

def api(token,path,data=None,reject=None,method=None):
    req=Request(base+'/api/v1/'+path,None if data is None else json.dumps(data).encode(),
        {'Content-Type':'application/json','Authorization':'Bearer '+token},method=method)
    try:
        with urlopen(req,timeout=10) as r:
            assert reject is None, (path,r.status)
            raw=r.read()
            return json.loads(raw) if raw and 'json' in r.headers.get('Content-Type','') else raw
    except HTTPError as e:
        assert e.code==reject,(path,e.code,e.read()[:180])
def signup(name):
    fields=dict(username=name,email=name+'@example.com',password=secrets.token_urlsafe(16),birth_date='2000-01-01')
    api('','auth/register',fields)
    token=api('','auth/login',fields)['access_token']
    return token,api(token,'social',{})['id']

secret=secrets.token_urlsafe(48)
with tempfile.TemporaryDirectory() as tmp:
    server=start()
    try:
        a,ai=signup('owner123')
        b,bi=signup('buddy123')
        c,ci=signup('other123')
        server.terminate()
        server.wait()
        server=start(ai)
        at='rooms/dm:'+bi
        bt='rooms/dm:'+ai
        api(a,at+'/messages',reject=403)
        api(a,'friends',{'username':'buddy123'})
        api(a,at+'/messages',{'body':'pending'},403)
        api(b,'friends/'+ai,{})
        api(a,'social',{'presence':'invisible'})
        assert api(b,'friends')[0]['presence']=='offline'
        api(a,at+'/pulse',{'typing':True})
        assert api(b,bt+'/pulse',{'typing':False})==[]
        api(a,'social',{'presence':'away'})
        assert api(b,'friends')[0]['presence']=='away'
        room=api(a,'rooms',dict(name='test',is_public=False,is_permanent=True,max_participants=20))['room']
        for who in [a,b]: api(who,'rooms/by-code/'+room['code']+'/join?chat_only=true',{})
        group='rooms/'+room['id']
        for x,y in [(at,bt),(group,group)]:
            api(a,x+'/pulse',{'typing':True})
            assert api(b,y+'/pulse',{'typing':False})==['owner123']
            api(a,x+'/messages',dict(body='hello',attachment=dict(name='a.txt',base64='YWJj')))
            msg=api(b,y+'/messages')[-1]
            assert msg['body']=='hello'
            if x==at: assert api(b,'social',{})['unread'][0][2]==1
            mid=str(msg['id'])
            path='/messages/'+mid
            assert api(b,y+path+'/file')==b'abc'
            api(c,y+path+'/file',reject=403)
            api(b,y+path+'/change',dict(action='edit',value='wrong'),403)
            api(b,y+path+'/change',dict(action='delete'),403)
            api(a,x+path+'/change',dict(action='edit',value='new'))
            api(b,y+path+'/change',dict(action='react',value='🔥'))
            msg=api(b,y+'/messages')[-1]
            assert msg['edited'] and msg['body']=='new' and json.loads(msg['reactions'])==[['🔥',bi]]
            api(b,y+'/messages',dict(body='reply',reply_to=int(mid)))
            assert api(a,x+'/messages')[-1]['reply_body']=='new'
            api(a,x+path+'/change',dict(action='delete'))
            assert api(b,y+'/messages')[-2]['deleted']
            assert api(b,y+'/messages')[-1]['reply_body'] is None
            api(b,y+path+'/file',reject=404)
        api(c,'admin',reject=403)
        assert len(api(a,'admin')['users'])>=3
        api(a,'admin',dict(action='block',value=ai),403)
        api(a,'admin',dict(action='block',value=ci))
        api(c,'social',{},403)
        api(a,'admin',dict(action='unblock',value=ci))
        assert api(c,'social',{})['id']==ci
        api(a,'admin',dict(action='lock',value=room['id']))
        assert not next(r for r in api(a,'admin')['rooms'] if r[0]==room['id'])[3]
        api(a,'friends/'+bi,method='DELETE')
        api(b,bt+'/messages',reject=403)
        print('Social checks passed')
    finally:
        server.terminate()
        server.wait()
