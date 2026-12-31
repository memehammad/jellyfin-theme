from api import *;import time,random
random.seed(2)
for _ in range(60):
    try:c("GET","/System/Info/Public");c("GET","/Startup/User");break
    except Exception:time.sleep(1)
c("POST","/Startup/Configuration",{"UICulture":"en-US","MetadataCountryCode":"US","PreferredMetadataLanguage":"en"})
c("POST","/Startup/User",{"Name":"demo","Password":"demo"});c("POST","/Startup/Complete")
a=login();u=a["User"]["Id"]
for n in('Mira','Jonas'):c("POST","/Users/New",{"Name":n,"Password":"x"})
for n,t,p in(("Movies","movies","movies"),("Shows","tvshows","shows"),("Music","music","music")):
    ty=[{"Type":x,"MetadataFetchers":[],"ImageFetchers":[],"MetadataFetcherOrder":[],"ImageFetcherOrder":[]} for x in("Movie","Series","Season","Episode","MusicArtist","MusicAlbum","Audio")]
    c("POST","/Library/VirtualFolders?"+urllib.parse.urlencode({"name":n,"collectionType":t,"paths":"/media/"+p,"refreshLibrary":"false"}),{"LibraryOptions":{"EnableRealtimeMonitor":False,"AutomaticallyAddToCollection":True,"PathInfos":[{"Path":"/media/"+p}],"TypeOptions":ty}})
try:
    c("POST","/LiveTv/TunerHosts",{"Type":"m3u","Url":"/media/live/l.m3u","FriendlyName":"tv","AllowStreamSharing":True,"TunerCount":0})
    c("POST","/LiveTv/ListingProviders?validateListings=false",{"Type":"xmltv","Path":"/media/live/g.xml","EnableAllTuners":True,"MovieCategories":["Movie"],"NewsCategories":["News"],"SportsCategories":["Sports"],"KidsCategories":["Kids"]})
except Exception as e:print('live',e,getattr(e,'read',lambda:b'')()[:300])
c("POST","/Library/Refresh")
def items(t,**k):return c("GET",f"/Items?"+urllib.parse.urlencode({"userId":u,"recursive":"true","includeItemTypes":t,"sortBy":"SortName",**k}))["Items"]
for _ in range(60):
    time.sleep(2)
    n=[len(items(t)) for t in("Movie","Episode","Audio")]
    if n[0]>=36 and n[1]>=96 and n[2]>=72:break
print(n)
for i in c("GET","/ScheduledTasks"):
    if i["Key"]=="RefreshGuide":c("POST","/ScheduledTasks/Running/"+i["Id"])
mv=items("Movie");ep=items("Episode");au=items("Audio");al=items("MusicAlbum")
S=lambda i,b:c("POST",f"/UserItems/{i['Id']}/UserData?userId={u}",b)
for i,x in enumerate(random.sample(mv,7)):S(x,{"PlaybackPositionTicks":int((.1+.12*i)*6e9)})
for x in mv[5:9]:S(x,{"Played":True})
for x in random.sample(mv,6)+al[:3]+au[3:8]+ep[4:6]:c("POST",f"/UserFavoriteItems/{x['Id']}?userId={u}")
sh=items("Series")
for s in sh[:4]:
    e=[x for x in ep if x["SeriesId"]==s["Id"]]
    for x in e[:random.randint(1,4)]:c("POST",f"/UserPlayedItems/{x['Id']}?userId={u}")
pl=c("POST","/Playlists",{"Name":"Rainy Sunday","Ids":[x["Id"] for x in au[::6]],"UserId":u,"MediaType":"Audio"})
c("POST","/Collections?"+urllib.parse.urlencode({"name":"Tide Collection","ids":",".join(x["Id"] for x in mv[2:6])}))
v=c("GET","/UserViews?userId="+u)["Items"]
json.dump({"tok":a["AccessToken"],"u":u,"sid":a["ServerId"],"views":{x.get("CollectionType") or x["Name"]:x["Id"] for x in v},"movie":mv[3]["Id"],"series":sh[0]["Id"],"album":al[0]["Id"],"artist":al[0]["AlbumArtists"][0]["Id"],"song":au[0]["Id"],"pl":pl["Id"],"genre":mv[3]["GenreItems"][0]["Id"] if mv[3].get("GenreItems") else ''},open("ids.json","w"),indent=1)
print(open("ids.json").read())
