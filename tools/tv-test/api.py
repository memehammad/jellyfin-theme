import json,urllib.request,urllib.parse
B="http://127.0.0.1:8096";H={"Content-Type":"application/json","Authorization":'MediaBrowser Client="t", Device="t", DeviceId="t", Version="1"'}
op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def c(m,p,b=None):
    r=op.open(urllib.request.Request(B+p,method=m,headers=H,data=json.dumps(b).encode() if b is not None else (b"" if m=="POST" else None)),timeout=40).read()
    try:return json.loads(r) if r else None
    except ValueError:return r
def login(u='demo',p='demo'):
    a=c("POST","/Users/AuthenticateByName",{"Username":u,"Pw":p});H["Authorization"]+=', Token="%s"'%a["AccessToken"];return a
