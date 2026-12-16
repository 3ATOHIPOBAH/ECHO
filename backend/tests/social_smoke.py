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
    credentials[name]=fields
    token=api('','auth/login',fields)['access_token']
    return token,api(token,'social',{})['id']

credentials={}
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
        gif='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
        api(b,'profile',dict(username='buddy123',avatar=gif,nickname_color='',tag_text='',tag_color='#ffffff'))
        assert api(b,'profile')['user']['avatar']==gif
        api(b,'card',dict(bio='hello',frame='ice',banner=None))
        assert api(a,'cards/'+bi)['bio']=='hello'
        assert 'Администратор' in api(b,'cards/'+ai)['badges']
        assert 'Администратор' not in api(a,'cards/'+bi)['badges']
        api(b,'card',dict(bio='x',frame='admin',banner=None),400)
        for x,y in [(at,bt),(group,group)]:
            api(a,x+'/messages',dict(body='vote',poll=['a','A']),400)
            api(a,x+'/messages',dict(body='vote',poll=['a','b']))
            poll=api(b,y+'/messages')[-1]
            change=y+'/messages/'+str(poll['id'])+'/change'
            api(b,change,dict(action='vote',value='2'),403)
            for option in (0,1):
                api(b,change,dict(action='vote',value=str(option)))
                assert json.loads(api(a,x+'/messages')[-1]['votes'])==[option]
            api(a,x+'/messages/'+str(poll['id'])+'/change',dict(action='delete'))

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
        login=api('','auth/login',credentials['buddy123'])
        second=login['access_token']
        devices=api(b,'sessions')['sessions']
        assert len(devices)==2 and devices[0][4] and not devices[1][4]
        api(c,'sessions/'+devices[1][0],method='DELETE',reject=404)
        api(b,'sessions/'+devices[1][0],method='DELETE')
        api(second,'sessions',reject=401)
        api('','auth/refresh',login,reject=400)
        api(b,'sessions')
        another=api('','auth/login',credentials['buddy123'])
        refreshed=api('','auth/refresh',another)['access_token']
        assert len(api(refreshed,'sessions')['sessions'])==2
        api(b,'sessions/others',method='DELETE')
        api(refreshed,'sessions',reject=401)
        assert len(api(b,'sessions')['sessions'])==1
        api(a,'friends',{'username':'buddy123'})
        api(b,'friends/'+ai,{})
        api(a,at+'/messages',{'body':'private'})
        msg=api(b,bt+'/messages')[-1]
        complaint=dict(target=ai,room='dm:'+ai,message=msg['id'],reason='test reason')
        api(c,'reports',complaint,403)
        api(b,'reports',complaint)
        api(b,'reports',complaint,400)
        api(b,'reports',dict(target=ci,reason='test user'))
        queue=api(a,'admin')['reports']
        assert queue[0][4]=='private' and len(queue)==2
        api(b,'admin',dict(action='resolve',value=str(queue[0][0])),403)
        api(a,'admin',dict(action='resolve',value=str(queue[0][0]),note='checked'))
        assert api(a,'admin')['events'][0][4]=='checked'
        api(a,group+'/messages',dict(body='@buddy123',attachment=dict(name='a.txt',base64='YWJj')))
        file_id=api(b,group+'/messages')[-1]['id']
        api(b,'blocks/'+ai,{})
        api(b,group+'/messages/'+str(file_id)+'/file',reject=404)
        assert api(b,'channel-unread')==[]
        api(a,group+'/pulse',dict(typing=True))
        assert not api(b,group+'/pulse',dict(typing=False))
        assert api(b,'blocks')==[[ai,'owner123']]
        api(a,at+'/messages',dict(body='blocked'),403)
        api(a,'friends',dict(username='buddy123'),403)
        assert not any(m['user_id']==ai for m in api(b,group+'/messages'))
        api(b,'blocks/'+ai,method='DELETE')
        assert not api(b,'blocks')
        api(a,'account/delete',credentials['owner123'],400)
        api(b,'account/delete',dict(password='wrong'),400)
        api(b,'account/delete',credentials['buddy123'])
        api(b,'sessions',reject=401)
        assert not any(row[0]==bi for row in api(a,'admin')['users'])
        print('Social and safety checks passed')
    finally:
        server.terminate()
        server.wait()
