(()=>{

const levels=['Small','Medium','Large']
const sizes=[.73,1.08,1.53]
const holdMs=1650

function trackStroke(d,now){
 if(d.stroke||d.target.tool==='ring'||now-d.now>410)return
 const along=d.target.tool==='tweezers'?-d.dy:Math.abs(d.dx)
 if(along>=Math.min(d.distance*.24,d.touch?14:10))d.stroke=true
}
function chargeTime(p){
 if(p.opened)return holdMs
 return ({deep:2180,stubborn:1980,filament:1890,closed:1760})[p.type]||holdMs
}
function zoneFor(p,expert=false){
 const shift=p.opened?-4:({deep:5,closed:-4,white:-4,stubborn:6})[p.type]||0
 const center=[28,54,80][p.level]+shift-[8,13,18][p.level]*(1-p.left)
 const spread=expert?7:12
 const centerPct=Math.round(center)
 return {low:centerPct-spread,high:centerPct+spread,center:centerPct}
}
function powerOf(d,now){
 const raw=!d.stroke?(now-d.now)/chargeTime(d.target):
  (d.target.tool==='tweezers'?-d.dy:Math.abs(d.dx))/d.distance
 return Math.max(0,Math.min(100,Math.round(raw*100)))
}
function resolveMove(p,power,expert=false,straight=true){
 const {low,high,center}=zoneFor(p,expert)
 if(!straight||power<5)return 'miss'
 if(power<low)return 'partial'
 if(power>high)return 'mark'
 return Math.abs(power-center)<=(expert?3:5)?'perfect':'clear'
}
function totalScore(clears,first,exact,scars){
 return clears*35+first*10+exact*5-scars*20
}
function gradeFor(points,count){
 const n=points/(count*50)
 return n>=.9?'S':n>=.75?'A':n>=.55?'B':n>=.35?'C':'D'
}

;(()=>{
 const el=id=>document.getElementById(id)
 const log=(name,props={})=>{
   try{window.plausible?.('PWA '+name,{props})}catch{}
 }
 const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true
 let prompt=null
 const panel=el('installSheet')
 function installState(){
    const app=installed()
    el('install').querySelector('span').textContent=app?'App info':'Install App'
    el('installTitle').textContent=app?'Pore Bloom is installed':'Keep Pore Bloom handy'
    el('installNow').hidden=app||!prompt
    el('installHelp').textContent=app?'Open the icon to play again. Your score lasts only for the current round.':
      prompt?'Install the game on this device. Once the game files are saved, you can come back and play offline.':
      /iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?
       'Open this site in Safari. Tap Share, choose Add to Home Screen, then tap Add. If needed, scroll down in the Share menu.':
       'In the browser menu, look for Install app or Add to Home screen. On Safari for Mac, use File and Add to Dock. If these options are missing, bookmark this page or copy the address.'
 }
 window.addEventListener('beforeinstallprompt',event=>{
   event.preventDefault();prompt=event;installState();log('Install Available')
 })
 window.addEventListener('appinstalled',()=>{
   prompt=null;panel.close();installState();log('Installed')
 })
 installState()
 el('install').onclick=()=>{
    log('Install Click');installState();el('copied').textContent=''
    if(!prompt)log('Install Help')
    panel.showModal()
 }
 el('installNow').onclick=async()=>{
   const action=prompt
   if(!action)return
   prompt=null;el('installNow').hidden=true
   try{
    await action.prompt()
    const {outcome}=await action.userChoice
    log('Install Result',{outcome})
    if(outcome==='accepted')panel.close()
   }catch{log('Install Result',{outcome:'error'})}
   installState()
 }
 el('copy').onclick=async()=>{
   try{await navigator.clipboard.writeText(el('address').value)
     el('copied').textContent='Link copied';log('Link Copied')
   }catch{el('address').select();el('copied').textContent='Select Copy from your device menu.'}
 }
 document.querySelectorAll('dialog').forEach(d=>{
   d.querySelector('.x').onclick=()=>d.close()
   d.addEventListener('click',e=>{
     const b=d.getBoundingClientRect()
     if(e.target===d&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))d.close()
   })
 })
 window.addEventListener('load',()=>{
   if(installed()){
     log('Page View')
     try{
       if(!sessionStorage.getItem('bloomSession')){log('Session');sessionStorage.setItem('bloomSession','1')}
     }catch{}
   }
   if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))
    navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>log('Service Worker Error'))
 })
 if(el('sum')){
   const slider=['cleared','first','precise','scars'].map(el)
   function update(){
     const [clear,first,exact,marks]=slider
     marks.max=clear.value
     first.max=exact.max=String(Number(clear.value)-Number(marks.value))
     const values=slider.map(s=>Number(s.value))
     slider.forEach(s=>el(s.id+'Value').value=s.value)
     el('sum').textContent=totalScore(...values)
     const [a,b,c,d]=values
     el('calc').textContent=[35*a,10*b,5*c].join(' + ')+' − '+20*d
   }
   slider.forEach(s=>s.oninput=update)
   el('max').onclick=()=>{for(const s of slider){s.max=20;s.value=s===el('scars')?0:20}update()}
   update()
 }
 if(el('dot')){
   let key='ring',start,frame,level=0
   const dot=el('dot'),g=el('practiceGauge'),tools=[...document.querySelectorAll('[data-practice]')],buttons=[...document.querySelectorAll('[data-level]')]
   const help={ring:'Hold and release in green',tweezers:'Hold or lift, release in green',vacuum:'Hold or slide, release in green'}
   const spot=()=>({tool:key,level,left:1})
   function show(pct){
     const band=zoneFor(spot())
     g.querySelector('strong').textContent=levels[level]
     g.querySelector('span').textContent=band.low+'–'+band.high+'%'
     g.querySelector('b').textContent=pct+'%'
     g.style.setProperty('--low',band.low+'%');g.style.setProperty('--high',band.high+'%')
     g.style.setProperty('--strength',pct+'%')
     g.dataset.kind=resolveMove(spot(),pct)
   }
   function stop(){
     start=null;cancelAnimationFrame(frame)
     dot.style.transform='';dot.style.setProperty('--sweep','0turn')
   }
   function begin(){
     stop()
     for(const item of tools)item.setAttribute('aria-pressed',String(item.dataset.practice===key))
     for(const item of buttons)item.setAttribute('aria-pressed',String(+item.dataset.level===level))
     const b=tools.find(b=>b.dataset.practice===key)
     el('step').textContent=help[key];dot.className=key
     dot.style.setProperty('--dot',[.68,1,1.26][level])
     el('try').href='/#'+key;el('try').querySelector('span').textContent='Use '+b.querySelector('span').firstChild.textContent.toLowerCase()
     el('trial').textContent='Release near the middle of green for +50'
     show(0)
   }
   for(const b of tools)b.onclick=()=>{key=b.dataset.practice;begin()}
   for(const b of buttons)b.onclick=()=>{level=Number(b.dataset.level);begin()}
   function finish(){
     if(!start)return
     const {dx,dy}=start
     const straight=key==='ring'?Math.hypot(dx,dy)<=25:!start.stroke||(key==='tweezers'?Math.abs(dx)<=-dy*.58:Math.abs(dy)<=Math.abs(dx)*.5)
     const value=powerOf(start,performance.now()),kind=resolveMove(spot(),value,false,straight)
     stop();show(value)
     el('trial').textContent={perfect:'Perfect! +50',clear:'Clean first try! +45',partial:'Too light. Residue left. Try more pressure.',mark:'Too much. A mark costs 20 points.',miss:'Missed. Start on the dot and try again.'}[kind]
   }
   function progress(){
     if(!start)return
     const value=powerOf(start,performance.now())
     show(value)
     if(value===100&&!start.stroke)return finish()
     dot.style.setProperty('--sweep',value/100+'turn')
     dot.style.transform='translate('+Math.min(70,Math.max(-70,start.dx))+'px,'+Math.min(50,Math.max(-65,start.dy))+'px)'
     frame=requestAnimationFrame(progress)
   }
   function down(id,x,y,touch=false){
     start={x,y,dx:0,dy:0,id,touch,distance:82,now:performance.now(),target:spot()}
     el('trial').textContent=help[key];progress()
   }
   dot.onpointerdown=e=>{
     if(start||e.button!==0)return
     dot.setPointerCapture(e.pointerId);down(e.pointerId,e.clientX,e.clientY,e.pointerType==='touch')
   }
   dot.onpointermove=e=>{
     if(start&&e.pointerId===start.id){start.dx=e.clientX-start.x;start.dy=e.clientY-start.y;trackStroke(start,performance.now())}
   }
   dot.onpointerup=e=>{if(start&&e.pointerId===start.id){dot.onpointermove(e);finish()}}
   dot.onlostpointercapture=e=>{if(start&&e.pointerId===start.id)begin()}
   dot.onkeydown=e=>{
     if(e.key===' '){e.preventDefault();if(!start&&!e.repeat)down('key',0,0)}
     else if(key==='tweezers'&&e.key==='ArrowUp'||key==='vacuum'&&['ArrowLeft','ArrowRight'].includes(e.key)){
       e.preventDefault();if(!start)down('key',0,0)
       start.stroke=true
       if(key==='tweezers')start.dy-=4;else start.dx+=4
     }
   }
   dot.onkeyup=e=>{if(start?.id==='key')finish()}
   dot.onblur=()=>{if(start)begin()}
   begin()
 }
})()

})()