/* The test Jellyfin with this repository's theme added and already signed in. Port 8098 */
const http = require('http'), net = require('net'), fs = require('fs'), path = require('path');
const T = path.resolve(__dirname, '../..') + '/', I = JSON.parse(fs.readFileSync('/tmp/w/ids.json'));
const type = { '.js': 'text/javascript', '.css': 'text/css' };
const top = `<script>window.plog=t=>{console.log(t);try{navigator.sendBeacon('/pagelog',t)}catch(e){}};localStorage.setItem('jellyfin_credentials',JSON.stringify({Servers:[{ManualAddress:location.origin,manualAddressOnly:true,Id:'${I.sid}',Name:'vm',LastConnectionMode:2,DateLastAccessed:Date.now(),AccessToken:'${I.tok}',UserId:'${I.u}'}]}));addEventListener('error',e=>plog('PAGE-ERROR '+e.message+' '+e.filename+':'+e.lineno));addEventListener('unhandledrejection',e=>plog('PAGE-REJECT '+(e.reason&&(e.reason.stack||e.reason.message||e.reason.status||e.reason))));let was='';setInterval(()=>{const t='PAGE-STATE '+JSON.stringify({w:innerWidth,h:innerHeight,d:devicePixelRatio,cards:document.querySelectorAll('.card').length,root:document.documentElement.className,hash:location.hash,focus:String((document.activeElement||{}).className).slice(0,90),text:String((document.activeElement||{}).textContent).trim().slice(0,40),video:[...document.querySelectorAll('video')].map(v=>v.currentTime+' '+v.videoWidth),empty:(document.querySelector('.jf-empty-home')||{}).textContent,ua:navigator.userAgent});if(t!==was)plog(was=t)},700)</script>`;
const end = '<link rel="stylesheet" href="/theme/theme.css">' + ['ambient-backdrop.js', 'card-hover-grow.js', 'row-refresh.js', 'glass/glass.js'].map(f => `<script defer src="/theme/${f}"></script>`).join('');
http.createServer((q, r) => {
    const u = q.url.split('?')[0];
    if (u === '/pagelog') { let b = ''; return q.on('data', d => b += d).on('end', () => { console.log(new Date().toISOString().slice(11, 19), b); r.end(); }); }
    if (u.startsWith('/theme/')) try { r.setHeader('content-type', type[path.extname(u)] || 'application/octet-stream'); return r.end(fs.readFileSync(T + path.normalize(u.slice(7)))); } catch { r.statusCode = 404; return r.end(); }
    const page = /^\/web\/(index.html)?$/.test(u), h = { ...q.headers };
    if (page) { delete h['accept-encoding']; delete h['if-none-match']; }
    const p = http.request({ host: '127.0.0.1', port: 8096, path: q.url, method: q.method, headers: h }, x => {
        if (!/\.(js|css|woff2|png|svg|json)$/.test(u)) console.log(new Date().toISOString().slice(11, 19), x.statusCode, q.method, q.url.slice(0, 160));
        if (!page) { r.writeHead(x.statusCode, x.headers); return x.pipe(r); }
        let b = ''; x.on('data', d => b += d).on('end', () => { delete x.headers['content-length']; delete x.headers.etag; r.writeHead(x.statusCode, x.headers); r.end(b.replace('<head>', '<head>' + top).replace('</body>', end + '</body>')); });
    });
    p.on('error', () => r.end()); q.pipe(p);
}).on('upgrade', (q, s, head) => {
    const c = net.connect(8096, '127.0.0.1', () => { c.write(`${q.method} ${q.url} HTTP/1.1\r\n` + Object.entries(q.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n'); c.write(head); s.pipe(c).pipe(s); });
    c.on('error', () => s.destroy()); s.on('error', () => c.destroy());
}).listen(8098, '0.0.0.0');
