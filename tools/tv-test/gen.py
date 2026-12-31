import os,random,json,subprocess
random.seed(4);R='/tmp/w/media';S='/tmp/w/seed';J=[]
def sh(*a):subprocess.run(a,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
ps=[subprocess.Popen(a,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) for a in [
 ['ffmpeg','-y','-f','lavfi','-i','gradients=s=640x360:r=24:c0=0x102040:c1=0xd06848:c2=0x204858:n=3:speed=.02','-f','lavfi','-i','sine=220','-t','600','-c:v','libx264','-preset','ultrafast','-crf','34','-pix_fmt','yuv420p','-c:a','aac','-b:a','48k',S+'/v.mp4'],
 ['ffmpeg','-y','-f','lavfi','-i','sine=330','-t','200','-c:a','libmp3lame','-b:a','64k',S+'/a.mp3']]]
def art(out,w,h,t=''):J.append(dict(seed=len(J)+3,w=w,h=h,t=t,out=out))
G='Action Drama Comedy Thriller Horror Romance Crime Fantasy Animation Documentary Adventure Mystery'.split()
N='Mara Voss,Idris Kole,Lena Hart,Tomas Reyes,Yuki Arden,Noor Salim,Felix Brandt,Ada Quill,Owen Marsh,Petra Lind,Kofi Lane,Iris Dahl'.split(',')
P='A quiet coastal town wakes to find the tide has not come back. {n} follows the empty seabed out past the lighthouse and learns that something is walking the other way. What begins as a rescue turns into a choice nobody in the town wants to make.'
def nfo(k,t,y,x=''):
    return f'<{k}><title>{t}</title><year>{y}</year><premiered>{y}-0{random.randint(1,9)}-1{random.randint(0,9)}</premiered><plot>{P.format(n=random.choice(N))}</plot><tagline>The sea keeps its own time.</tagline><rating>{random.uniform(5,9.3):.1f}</rating><mpaa>PG-13</mpaa>'+''.join(f'<genre>{g}</genre>' for g in random.sample(G,3))+'<studio>Lantern Pictures</studio><director>Ada Quill</director>'+''.join(f'<actor><name>{a}</name><role>Role</role><type>Actor</type></actor>' for a in random.sample(N,6))+x+f'</{k}>'
movies='The Last Tide,Paper Lanterns,Night Ferry,Copper Sky,A House of Salt,Signal Lost,The Orchard Thief,Winterlight,Second Moon,Glass Harbour,The Long Quiet,Ember Road,Saltwater Kings,Hollow Pines,Blue Hour,The Cartographer,Static Hearts,Under the Ninth Bridge,Marigold,Northbound,The Clockmaker’s Daughter,Low Orbit,Vesper,Kites Over Marrow Hill,Dust and Honey,The Understudy,Iron Lullaby,Fathom,A Minor Miracle,Redwood,The Quiet Machine Who Learned to Dance in the Rain and Never Stopped,Ox,Tangerine Dream House,Sleepwalkers,Ninth Street,Yesterday’s Weather'.split(',')
open(S+'/x','w')
def link(a,b):os.path.exists(b) or os.symlink(a.replace('/tmp/w','/w'),b)
for i,t in enumerate(movies):
    y=random.randint(1968,2026);d=f'{R}/movies/{t} ({y})';os.makedirs(d,exist_ok=True);link(S+'/v.mp4',f'{d}/{t} ({y}).mp4')
    if t!='Ox':art(d+'/poster.jpg',600,900,t)
    art(d+'/fanart.jpg',1600,900);art(d+'/landscape.jpg',800,450,t)
    open(d+'/movie.nfo','w').write(nfo('movie',t,y,'<set><name>Tide Collection</name></set>' if i in(0,2,9,12) else ''))
for t in 'Harbour Lights,The Night Desk,Cold Meridian,Fieldnotes,Little Gods,Station Eleven Miles,Good Neighbours,Afterglow'.split(','):
    y=random.randint(2005,2026);d=f'{R}/shows/{t} ({y})';os.makedirs(d,exist_ok=True)
    art(d+'/poster.jpg',600,900,t);art(d+'/fanart.jpg',1600,900);art(d+'/landscape.jpg',800,450,t);open(d+'/tvshow.nfo','w').write(nfo('tvshow',t,y))
    for s in(1,2):
        sd=f'{d}/Season {s:02}';os.makedirs(sd,exist_ok=True)
        for e in range(1,7):
            b=f'{sd}/{t} S{s:02}E{e:02}';link(S+'/v.mp4',b+'.mp4');art(b+'-thumb.jpg',640,360);open(b+'.nfo','w').write(nfo('episodedetails',random.choice(['The Arrival','Low Water','What Mara Saw','Nine Letters','A Door in the Dark','Slack Tide']),y,f'<season>{s}</season><episode>{e}</episode>'))
for a,als in {'Velvet Static':['Night Bus','Soft Machines'],'The Paper Boats':['Tidal','Letters Home'],'Orla Finch':['Marrow'],'Kite Season':['Low Sun','Windbreak'],'Juno Avery':['Halflight'],'Brass Garden':['Greenhouse']}.items():
    os.makedirs(f'{R}/music/{a}',exist_ok=True);art(f'{R}/music/{a}/folder.jpg',600,600);art(f'{R}/music/{a}/backdrop.jpg',1600,900)
    for al in als:
        d=f'{R}/music/{a}/{al}';os.makedirs(d,exist_ok=True);art(d+'/cover.jpg',600,600,al)
        for n,tr in enumerate('Opening,Slow Light,Harbour,Paper Moon,Static,Goodnight Marrow Hill,Undertow,Home'.split(','),1):
            J.append(('m',f'{d}/{n:02} {tr}.mp3',tr,al,a,n))
A=[j for j in J if isinstance(j,dict)];T=[j for j in J if not isinstance(j,dict)]
os.makedirs(R+'/live',exist_ok=True)
import datetime as D
m='#EXTM3U\n';x='<tv>'
C='Lantern One,Harbour News,Marrow Sport,Kids Kite,Night Cinema,Brass Radio TV,Orchard Food,Deep Blue'.split(',')
now=D.datetime.now(D.timezone.utc).replace(minute=0,second=0,microsecond=0)-D.timedelta(hours=2)
for i,c in enumerate(C,1):
    m+=f'#EXTINF:-1 tvg-id="c{i}" tvg-chno="{i}" tvg-name="{c}",{c}\nhttp://127.0.0.1:8099/v.mp4?c={i}\n';x+=f'<channel id="c{i}"><display-name>{c}</display-name></channel>'
P2=''
for i,c in enumerate(C,1):
    t=now
    while t<now+D.timedelta(hours=60):
        e=t+D.timedelta(minutes=random.choice([15,30,30,45,60,90,120]));f=lambda z:z.strftime('%Y%m%d%H%M%S +0000')
        n=random.choice(['Evening News','Tide Tables Live','The Great Harbour Bake','Match of the Night','Kite Club','Film: Northbound','Quiz Hour','Deep Water','Weather','Late Show with Ada Quill'])
        cat={'Evening News':'News','Weather':'News','Match of the Night':'Sports','Kite Club':'Kids','Film: Northbound':'Movie'}.get(n,'Series')
        P2+=f'<programme start="{f(t)}" stop="{f(e)}" channel="c{i}"><title>{n}</title><desc>{P.format(n="Mara")}</desc><category>{cat}</category></programme>';t=e
open(R+'/live/l.m3u','w').write(m);open(R+'/live/g.xml','w').write(x+P2+'</tv>')
json.dump(A,open('/tmp/w/titles.json','w'));[p.wait() for p in ps]
from concurrent.futures import ThreadPoolExecutor
def tag(j):
    _,o,tr,al,a,n=j;sh('ffmpeg','-y','-i',S+'/a.mp3','-c','copy','-metadata','title='+tr,'-metadata','album='+al,'-metadata','artist='+a,'-metadata','album_artist='+a,'-metadata',f'track={n}','-metadata','date=2021','-metadata','genre=Indie',o)
list(ThreadPoolExecutor(4).map(tag,T))
print(len(A),len(T))
