// draws posters, backdrops, episode stills and covers for invented titles
const {chromium}=require('playwright'),fs=require('fs');
const M=JSON.parse(fs.readFileSync('titles.json'));
const page=(j)=>{let s=j.seed*7919;const r=()=>(s=(s*16807+11)%2147483647)/2147483647;r();r();
 const h=Math.floor(r()*360),h2=(h+40+r()*140)%360,w=j.w,H=j.h;let g='';
 g+=`<defs><linearGradient id=a x2=0 y2=1><stop stop-color="hsl(${h},55%,16%)"/><stop offset=.65 stop-color="hsl(${h2},62%,46%)"/><stop offset=1 stop-color="hsl(${h2+25},75%,66%)"/></linearGradient><radialGradient id=s><stop stop-color="hsl(${h2+30},95%,88%)"/><stop offset=.35 stop-color="hsl(${h2+30},90%,72%)"/><stop offset=1 stop-color="hsl(${h2+30},90%,60%)" stop-opacity=0 /></radialGradient></defs><rect width=${w} height=${H} fill="url(#a)"/>`;
 for(let i=0;i<60;i++)g+=`<circle cx=${r()*w} cy=${r()*H*.5} r=${r()*w/400+.6} fill="#fff" opacity=${r()*.7} />`;
 const R=Math.min(w,H)*(.18+r()*.2);g+=`<circle cx=${w*(.25+r()*.5)} cy=${H*(.3+r()*.2)} r=${R*1.6} fill="url(#s)"/>`;
 for(let k=0;k<4;k++){let y=H*(.52+k*.12),p=`M0 ${H}L0 ${y}`;const n=5+Math.floor(r()*7);for(let i=1;i<=n;i++)p+=`Q${w*(i-.5)/n} ${y-r()*H*.2} ${w*i/n} ${y+r()*H*.05}`;g+=`<path d="${p}L${w} ${H}Z" fill="hsl(${h+k*8},45%,${30-k*7}%)"/>`}
 const f=['Georgia,serif','DejaVu Sans,sans-serif','DejaVu Serif,serif','Liberation Sans,Arial,sans-serif'][Math.floor(r()*4)];
 return `<body style="margin:0;overflow:hidden"><svg width=${w} height=${H}>${g}</svg>${j.t?`<div style="position:absolute;inset:auto 5% 7%;text-align:center;color:#fff;font:700 ${w/9}px/1.05 ${f};letter-spacing:.04em;text-shadow:0 2px 14px #000a">${j.t}</div>`:''}`};
(async()=>{const b=await chromium.launch();const q=[...M];await Promise.all([1,2,3,4].map(async()=>{const p=await b.newPage();while(q.length){const j=q.shift();await p.setViewportSize({width:j.w,height:j.h});await p.setContent(page(j));await p.screenshot({path:j.out,type:'jpeg',quality:85})}}));await b.close()})()
