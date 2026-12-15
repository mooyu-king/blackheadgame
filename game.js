(()=>{

const DURATION = 60000
const TOOLS = ['ring', 'tweezers', 'vacuum']
const ZONES = ['tip', 'bridge', 'left', 'right']

function makeRound(code) {
  if (typeof code !== 'string' || !/^B1-[LN]-[0-9A-F]{8}$/.test(code) || code.length !== 13)
    throw new Error('Invalid round data')
  let state = Number.parseInt(code.slice(5), 16)
  function shuffle(source) {
    const items = [...source]
    for (let i = items.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      const j = Math.floor((state / 4294967296) * (i + 1))
      ;[items[i], items[j]] = [items[j], items[i]]
    }
    return items
  }
  const tools = shuffle(TOOLS.flatMap((tool, i) => Array(i === 0 ? 8 : 6).fill(tool)))
  const targets = ZONES.flatMap(zone =>
    shuffle([0,1,2,3,4,5,6,7]).slice(0,5).map(slot =>
      ({ id: zone + '-' + slot, tool: tools.pop() })))
  return { code, character: code[3], targets }
}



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

const ZONE_MAP = {
  tip: [[0,.018],[-.069,.075],[.067,.09],[-.092,.001],[.089,.002],[-.048,-.055],[.048,-.058],[0,.112]],
  bridge: [[0,.167],[-.069,.195],[.073,.187],[.011,.236],[-.081,.275],[.08,.26],[0,.313],[-.117,.132]],
  left: [[-.17,.037],[-.22,-.046],[-.27,-.09],[-.188,-.1],[-.146,-.045],[-.24,.007],[-.272,-.03],[-.315,-.069]]
}
ZONE_MAP.right = ZONE_MAP.left.map(([x,y])=>[-x,y])
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
function positions(code, timed) {
  const deck=makeRound(code).targets
  const taskTools=['ring','ring','ring','tweezers','vacuum','ring','vacuum','tweezers','ring','tweezers','ring','vacuum']
  const list=timed?deck:deck.filter((_,i)=>i%5<3).map(({id},i)=>({id,tool:taskTools[i]}))
  const seed=Number.parseInt(code.slice(-8),16)
  const ringTypes=timed?['black','deep','closed','stubborn']:['black','black','deep','closed','stubborn','deep']
  let ringIndex=0
  return list.map((t,i)=>{
    const [zone,slot]=t.id.split('-'), [x,y]=ZONE_MAP[zone][Number(slot)]
    const level=(i+(timed?seed%3:0))%3
    const recessed=(zone==='left'||zone==='right')&&i%(timed?5:3)!==0
    const type=t.tool==='ring'?ringTypes[ringIndex++%ringTypes.length]:t.tool==='vacuum'?'white':'filament'
    return {...t,type,originalTool:t.tool,opened:false,preciseStart:false,cooled:0,zone,x,y,recessed,level,left:1,marked:false,tries:0}
  })
}

function exposure(p,yaw){
 if(!p.visible)return 0
 if(!p.recessed)return 1
 const turn=(p.zone==='left'?1:-1)*yaw
 const t=clamp((turn-7-p.level*2)/14,0,1)
 return t*t*(3-2*t)
}
function randomBoard(){
 return 'B1-L-'+Math.floor(Math.random()*4294967296).toString(16).toUpperCase().padStart(8,'0')
}
const roster=['Lin','Kai','Yuna','Jade']
const modeNames={free:'Free Play',precision:'Precision',challenge:'60s Rush',pk:'Friend PK'}
function newSession(mode='free',code='B1-L-00000001',faceId=0){
 const timed=mode==='challenge'||mode==='pk'
 const spots=positions(code,timed),cleared=new Set()
 const s={code,mode,faceId,timed,expert:mode==='precision',spots,cleared,tool:'ring',started:null,
   elapsed:0,first:0,steady:0,points:0,marks:0,partials:0,misses:0,done:false,viewing:false,caring:false}
 s.start=now=>{if(!s.done&&s.started===null)s.started=now}
 s.tick=now=>{
   if(s.started!==null&&!s.done){
     s.elapsed=Math.max(s.elapsed,Math.floor(now-s.started))
     if(timed&&s.elapsed>=DURATION){s.elapsed=DURATION;s.done=true}
   }
   return s.done
 }
 s.attempt=(p,power,now,straight=true)=>{
   if(s.tick(now)||s.started===null||s.viewing||s.caring||!spots.includes(p)||s.tool!==p.tool||
      cleared.has(p.id)||!Number.isInteger(power)||power<0||power>100)return null
   const kind=resolveMove(p,power,s.expert,straight),old=s.points
   p.tries++
   if(kind==='miss')s.misses++
   else if(kind==='partial'){
     const fraction=power/zoneFor(p,s.expert).low
     p.left=Math.max(.18,p.left*(1-.73*fraction));s.partials++
   }else{
     if(!p.opened&&(p.type==='closed'||p.type==='stubborn')&&kind!=='mark'){
       p.opened=true;p.preciseStart=kind==='perfect'
       p.tool=p.type==='closed'?'vacuum':'tweezers'
       p.left=1
       return {kind:'opened',delta:0}
     }
     cleared.add(p.id);p.left=0
     p.marked=kind==='mark'
     if(p.marked)s.marks++
     if(p.tries===(p.opened?2:1)&&!p.marked)s.first++
     if(kind==='perfect'&&(!p.opened||p.preciseStart))s.steady++
     s.points=totalScore(cleared.size,s.first,s.steady,s.marks)
     if(cleared.size===spots.length||(s.expert&&s.marks>=3))s.done=true
   }
   return {kind,delta:s.points-old}
 }
 return s
}
function resultOf(s){
 return {code:s.code,faceId:s.faceId,points:s.points,clears:s.cleared.size,seconds:Math.floor(s.elapsed/1000)}
}
function compareScores(a,b){
 if(a.code!==b.code||a.faceId!==b.faceId)throw Error('Different boards')
 return Math.sign(a.points-b.points||a.clears-b.clears||(a.clears===20?b.seconds-a.seconds:0))
}

function checksum(text){
 let value=7
 for(const c of text)value=(value*31+c.charCodeAt(0))%997
 return String(value).padStart(3,'0')
}
function challengeCode(s){
 const r=resultOf(s)
 const str=['PB3',r.code.slice(-8),r.faceId,r.points,r.clears,r.seconds].join('-')
 return str+'-'+checksum(str)
}
function parseCode(text){
 const code=text.trim().toUpperCase()
 const m=/^(PB3-([A-F0-9]{8})-([0-3])-(\d{1,4})-(\d{1,2})-(\d{1,2}))-(\d{3})$/.exec(code)
 if(!m||checksum(m[1])!==m[7])return null
 const points=+m[4],clears=+m[5],seconds=+m[6]
 if(clears>20||points%5||points<15*clears||points>50*clears||seconds>60||(clears<20&&seconds!==60))return null
 return {code:'B1-L-'+m[2],faceId:+m[3],points,clears,seconds,remote:true}
}

function hasVisibleSpot(points,s,yaw){
 return points.some(p=>!s.cleared.has(p.id)&&exposure(p,yaw)>=.35)
}
function findSpot(points,s,yaw,x,y,touch,includeCleared=false){
 let closest=null,best=Infinity
 for(const p of points){
   if(exposure(p,yaw)<.35)continue
   const model=p.model||p
   if(s.cleared.has(p.id)){
     if(!includeCleared)continue
     const d=Math.hypot(p.x-x,p.y-y)
     if(d<=Math.max(touch?11:8,p.r*1.35)&&d<best){closest=p;best=d}
     continue
   }
   const offset=model.tool==='tweezers'?p.r*.78:0
   const d=Math.min(Math.hypot(p.x-x,p.y-y),Math.hypot(p.x-x,p.y-offset-y))
   if(d>Math.max(touch?22:16,p.r*1.6))continue
   const weight=d+(model.tool!==s.tool&&d>Math.max(5,p.r*.9)?(touch?6:4):0)
   if(weight<best){closest=p;best=weight}
 }
 return closest
}

function coolArea(s,points,pad,radius,elapsed){
 if(!s.caring)return
 for(const p of points){
   const m=p.model
   if(!s.cleared.has(m.id)||m.cooled>=1)continue
   const dist=Math.hypot(p.x-pad.x,p.y-pad.y)
   if(dist<=radius)m.cooled=clamp(m.cooled+clamp(elapsed,0,100)/(m.marked?1000:680),0,1)
 }
}
function carePercent(s){
 if(!s.cleared.size)return 0
 const sum=s.spots.reduce((n,p)=>n+p.cooled,0)
 return Math.floor(100*sum/s.cleared.size)
}
function createInput(getSession,hit,view,notify,canSeek=()=>true) {
  const contacts=new Map()
  let drag=null, pair=null, suspended=false
  const angle=(across,along)=>Math.atan2(Math.abs(across),along)*180/Math.PI
  const camera={yaw:0,pitch:0,zoom:1,panX:0,panY:0,locked:false}
  function setZoom(value,x=.5,y=.5){
    const {width,height}=view(),base=Math.min(width*1.06,height*1.12)
    const z=clamp(value,1,3), ratio=z/camera.zoom
    camera.panX=clamp(camera.panX*ratio+((.5-x)*width/base)*(ratio-1),-.31*(z-1),.31*(z-1))
    camera.panY=clamp(camera.panY*ratio+((.5-y)*height/base)*(ratio-1),-.28*(z-1),.28*(z-1))
    camera.zoom=z
  }
  function cancel(){
    drag=pair=null
    contacts.clear()
    suspended=false
  }
  function aim(yaw=0,pitch=0,zoom=1){
    cancel()
    Object.assign(camera,{yaw:clamp(yaw,-55,55),pitch:clamp(pitch,-30,30),zoom:clamp(zoom,1,3),panX:0,panY:0})
  }
  function fingers(){
    const [a,b]=contacts.values()
    return {distance:Math.max(6,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2,y:(a.y+b.y)/2}
  }
  function down(e,now){
    if(contacts.has(e.id))return
    contacts.set(e.id,e)
    if(contacts.size>1){
      drag=null
      pair=contacts.size===2&&!suspended?{...fingers(),...camera}:null
      suspended=true
      return
    }
    const s=getSession()
    const origin={id:e.id,x:e.x,y:e.y,now,yaw:camera.yaw,pitch:camera.pitch}
    if(s.done||s.caring||s.viewing||e.orbit){
      if(!s.caring&&!camera.locked)drag={...origin,kind:'orbit'}
      return
    }
    drag={...origin,kind:'seek',aiming:camera.locked,pending:null}
    seek(e,now,true)

    if(drag?.kind==='seek'&&!camera.locked&&!canSeek())drag.kind='orbit'
  }
  function engage(e,point,t,now,slid){
    if(!e.touch)getSession().start(now)
    const {width,height}=view()
    const space=t.tool==='tweezers'?e.y:Math.max(e.x,width-e.x)
    const distance=Math.max(34,Math.min(space-5,clamp(Math.min(width,height)*.38,74,132)))

    drag={kind:'tool',target:t,id:e.id,x:e.x,y:e.y,now,point,touch:e.touch,distance,
      dir:e.x>width/2?-1:1,dx:0,dy:0,slid}
  }
  function report(kind,t){
    const key=kind+(t?.id||'')
    if(drag.reported===key)return
    drag.reported=key
    notify(kind,t)
  }
  function seek(e,now,initial=false){
    const s=getSession()
    if(s.done||s.caring||s.viewing){drag=null;return}
    const point=hit(e.x,e.y,e.touch)
    const t=point&&s.spots.find(p=>p.id===point.id)
    const cleared=t&&s.cleared.has(t.id)
    const match=t&&!cleared&&t.tool===s.tool
    const distance=Math.hypot(e.x-drag.x,e.y-drag.y)


    if((initial&&t)||now-drag.now>=160)drag.aiming=true
    if(!drag.aiming&&distance>(e.touch?28:34)&&!match){
      drag.kind='orbit';drag.moved=true
      orbit(drag.yaw,drag.pitch,e.x-drag.x,e.y-drag.y)
      return
    }
    if(!match){
      drag.pending=null
      if(cleared)report('cleared',t)
      else if(t)report('wrong',t)
      else if(drag.aiming||drag.reported)report('empty')
      return
    }
    if(initial){engage(e,point,t,now,false);return}

    const prev=drag.pending
    if(!prev||prev.id!==t.id||Math.hypot(e.x-prev.x,e.y-prev.y)>(e.touch?9:6)){
      drag.pending={id:t.id,x:e.x,y:e.y,at:now}
      report('steady',t)
    }else if(now-prev.at>=90)engage(e,point,t,prev.at+90,true)
  }
  function orbit(yaw,pitch,dx,dy){
    if(camera.locked)return
    const {width,height}=view()
    camera.yaw=clamp(yaw+dx*145/width/Math.sqrt(camera.zoom),-55,55)
    camera.pitch=clamp(pitch-dy*90/height/Math.sqrt(camera.zoom),-30,30)
  }
  function move(e,now){
    if(!contacts.has(e.id))return
    contacts.set(e.id,e)
    if(pair&&contacts.size===2){
      const {width,height}=view(),cur=fingers()
      if(!camera.locked){
        Object.assign(camera,{zoom:pair.zoom,panX:pair.panX,panY:pair.panY})
        setZoom(pair.zoom*cur.distance/pair.distance,pair.x/width,pair.y/height)
        orbit(pair.yaw,pair.pitch,cur.x-pair.x,cur.y-pair.y)
      }
      return
    }
    if(suspended||!drag||drag.id!==e.id)return
    drag.dx=e.x-drag.x;drag.dy=e.y-drag.y
    const {dx,dy}=drag
    if(drag.kind==='seek'){seek(e,now);return}
    if(drag.kind==='orbit'){
      if(!drag.moved&&dx*dx+dy*dy<16)return
      drag.moved=true;orbit(drag.yaw,drag.pitch,dx,dy)
    }else{
      if(!drag.slid)trackStroke(drag,now)
      if(!drag.stroke&&Math.hypot(dx,dy)>(drag.touch?33:25)){
        drag=null;notify('cancel')
      }
    }
  }
  function progress(now){
    return drag?.kind==='tool'?powerOf(drag,now)/100:0
  }
  function finish(now){
    const s=getSession()
    const {target,dx,dy,point}=drag
    const duration=now-drag.now
    const force=powerOf(drag,now)
    const straight=!drag.stroke||(target.tool==='tweezers'?
         angle(dx,-dy)<=30:Math.abs(dy)<=Math.abs(dx)*.50)
    const hold={...drag,target:{...target},end:now,left:target.left}
    drag=null
    if(duration<70&&force<5){notify('cancel');return}
    s.start(hold.now)
    const result=s.attempt(target,force,now,straight)
    if(result)notify(result.kind,point,result.delta,hold)
  }
  function frame(now){
    const s=getSession()
    if(drag?.kind==='tool'&&now-drag.now>=100)s.start(drag.now)
    if(s.tick(now)&&drag?.kind==='tool')drag=null
    if(drag?.kind==='tool'&&!drag.stroke&&now-drag.now>=chargeTime(drag.target))finish(now)
    if(drag?.kind==='seek'&&(drag.pending||!drag.aiming)){
      seek(contacts.get(drag.id),now)
    }
  }
  function up(e,now,interrupted=false){
    if(!contacts.has(e.id))return
    if(!interrupted&&!suspended&&drag?.id===e.id&&drag.kind==='seek'){
      if(drag.pending&&now-drag.pending.at>=90)seek(e,now)
      if(drag?.kind==='seek'&&!drag.reported)notify('empty')
    }
    if(!interrupted && !suspended && drag?.id===e.id && drag.kind==='tool'){
      move(e,now)
      if(drag?.kind==='tool')finish(now)
    }
    contacts.delete(e.id);pair=drag=null
    suspended=contacts.size>0
  }
  return {camera,down,move,up,cancel,aim,setZoom,progress,frame,active:()=>drag,busy:()=>contacts.size>0}
}

function makeSurface(studio = false) {
  const cols = 256, rows = 180
  const count = (cols+1)*(rows+1)
  const position = new Float32Array(count*3)
  const normals = new Float32Array(count*3)
  const pigment = new Float32Array(count)
  const sq = x => x*x
  const bell = (x,y,w,h) => Math.exp(-sq(x/w)-sq(y/h))
  let seed = 5315
  function random() {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const spots = Array.from({length:studio ? 0 : 50}, () => {
    const x = random()*.56-.28
    return [x, random()*.25-.105 - Math.abs(x)*.27, .005+.007*random()]
  })
  for (let j=0; j<=rows; j++) for (let i=0; i<=cols; i++) {
    const n = j*(cols+1)+i
    const s = i/cols*2-1
    const a = s*(.78+.92*s*s)
    const y = (j/rows*2-1)*1.16
    const x = 1.26*Math.sin(a)
    const u = Math.abs(x)
    const g = (xc,yc,w,h) => bell(u-xc,y-yc,w,h)
    const eye = y-.42-.48*sq(u-.54)
    const lip = y+.533-.17*u*u+.012*Math.cos(18*u)
    const nostril = g(.142,-.147+.32*(u-.141),.074,.031)
    const seam = g(.303-1.1*sq(y+.1),-.095,.022,.095)
    const lid = bell(u-.54,eye,.24,.012)
    const mouth = bell(x,lip,.31,.014)
    let z = 1.30*(Math.cos(a)-1) - .14*y*y

    z += .115*g(.53,.73,.44,.12)-.105*g(.50,.48,.32,.23)
       + .077*g(.55,.49,.19,.105)-.012*lid+.093*g(.65,.06,.39,.32)

    z += .22*g(0,.26,.175,.50)+.08*g(0,.09,.31,.36)
       + .205*Math.exp(-sq(sq(u/.179))-sq((y+.009)/.148))
       + .167*g(.225,-.07,.092,.10)+.083*g(0,-.16,.063,.060)
       - .071*nostril-.016*seam
    z += .045*g(.28,-.06,.11,.17) - .016*g(.33-.53*(y+.20),-.33,.064,.21)

    z += .094*g(0,-.44,.48,.24)+.023*g(.064,-.34,.037,.108)
       + .065*bell(u-.087,lip-.046,.18,.041) + .075*bell(u,lip+.072,.244,.063)
       - .030*mouth - .027*g(.354,-.512,.058,.057)
    let p = 1-.98*nostril-.10*seam-.65*lid-.67*mouth
       - .1*g(.539,.422,.223,.025)-.12*bell(u,lip,.33,.09)
    if (u<.32 && y<.2 && y>-.22) {
      for (const [sx,sy,r] of spots) {
        if (Math.abs(sx-x)>r*2 || Math.abs(sy-y)>r*2) continue
        const f = bell(x-sx,y-sy,r,r)
        p -= .65*f
        z += .006*f
      }
    }
    if(studio) {
      p -= .26*nostril+.06*seam+.24*lid+.06*g(.25,-.155,.17,.06)

      z += .032*g(.18,.02,.096,.14)+.022*g(.125,-.081,.09,.053)
    }
    pigment[n] = Math.max(.1,p+(studio?.008:.018)*(random()-.5))
    position.set([x,y,z-.105],n*3)
  }
  for (let j=0; j<=rows; j++) for (let i=0; i<=cols; i++) {
    const n = (j*(cols+1)+i)*3
    const l = i>0 ? n-3:n, r = i<cols ? n+3:n
    const d = j>0 ? n-3*(cols+1):n, t = j<rows ? n+3*(cols+1):n
    const nx = -(position[r+2]-position[l+2])/(position[r]-position[l])
    const ny = -(position[t+2]-position[d+2])/(position[t+1]-position[d+1])
    const length = Math.sqrt(nx*nx+ny*ny+1)
    normals.set([nx/length,ny/length,1/length],n)
  }
  return { position,normals,pigment,cols,rows }
}


function portrait(texture,faceId=0) {
  const {position:rest,normals:normal,cols,rows}=makeSurface(true)
  const count=rest.length/3, vec=()=>new Float32Array(count)

  for(let i=0;i<count;i++){
    const k=i*3,x=Math.abs(rest[k]),y=rest[k+1],mask=clamp((x-.34)/.28,0,1)
    const gaussian=(center,radius)=>Math.exp(-(((y-center)/radius)**2))
    const nose=Math.exp(-((x/.32)**2+(y/.39)**2))
    rest[k]*=1+([0,.12,-.065,-.04][faceId])*nose
    rest[k+2]+=nose*[0,.023,-.046,.017][faceId]
    rest[k+2]+=mask*(.064*gaussian(.06,.23)-.051*gaussian(.48,.19)-.14*gaussian(-.81,.35)-.075*y*y)
  }
  for(let row=1;row<rows;row++)for(let col=1;col<cols;col++){
    const k=(row*(cols+1)+col)*3,v=3*(cols+1)
    const nx=(rest[k-1]-rest[k+5])/(rest[k+3]-rest[k-3])
    const ny=(rest[k-v+2]-rest[k+v+2])/(rest[k+v+1]-rest[k-v+1])
    const length=Math.hypot(nx,ny,1)
    normal[k]=nx/length;normal[k+1]=ny/length;normal[k+2]=1/length
  }
  const pos=rest.slice(),X=vec(),Y=vec(),Z=vec(),U=vec(),V=vec(),lit=vec(),facing=vec(),red=vec()
  const {data:albedo,width:tw,height:th}=texture
  const index=(x,y)=>{
    let i=0
    while(i<cols&&rest[(i+1)*3]<x)i++
    if(i<cols&&x-rest[3*i]>rest[3*i+3]-x)i++
    return Math.round((y/1.16+1)*rows/2)*(cols+1)+i
  }
  const lens=(d,s)=>d<s?d:s+(.498-s)*Math.tanh((d-s)/(.498-s))
  for(let i=0;i<count;i++){
    const x=rest[3*i],y=rest[3*i+1]
    const stretch=[1,1.12,.94,.9][faceId]
    U[i]=(.5+Math.sign(x)*lens(Math.abs(x)*.508*stretch,.377))*(tw-2)
    const line=y-[.014,-.02,.028,.026][faceId]
    V[i]=(.5-Math.sign(line)*lens(Math.abs(line)*.556,.393))*(th-2)
  }
  let w,h,buffer,zBuffer
  function triangle(a,b,c){
    const x=X[a],y=Y[a],dx=X[b]-x,dy=Y[b]-y,ex=X[c]-x,ey=Y[c]-y
    const det=dx*ey-ex*dy
    if(det>=-.000001)return
    const minX=Math.max(0,Math.ceil(Math.min(x,X[b],X[c]))),maxX=Math.min(w-1,Math.floor(Math.max(x,X[b],X[c])))
    const minY=Math.max(0,Math.ceil(Math.min(y,Y[b],Y[c]))),maxY=Math.min(h-1,Math.floor(Math.max(y,Y[b],Y[c])))
    for(let iy=minY;iy<=maxY;iy++)for(let ix=minX;ix<=maxX;ix++){
      const i=iy*w+ix
      const q=((ix-x)*ey-(iy-y)*ex)/det,r=((iy-y)*dx-(ix-x)*dy)/det,p=1-q-r
      if(q<-.00001||r<-.00001||p<-.00001)continue
      const depth=p*Z[a]+q*Z[b]+r*Z[c]
      if(depth<=zBuffer[i])continue
      zBuffer[i]=depth
      const u=p*U[a]+q*U[b]+r*U[c],v=p*V[a]+q*V[b]+r*V[c]
      const tx=u|0,ty=v|0,s=u-tx,t=v-ty,j=(ty*tw+tx)*4,end=j+tw*4
      const light=p*lit[a]+q*lit[b]+r*lit[c],warm=p*red[a]+q*red[b]+r*red[c]
      const p0=(1-s)*(1-t),p1=s*(1-t),p2=(1-s)*t,p3=s*t
      for(let k=0;k<3;k++){
        const value=p0*albedo[j+k]+p1*albedo[j+k+4]+p2*albedo[end+k]+p3*albedo[end+k+4]
        buffer[i*4+k]=value*light+warm*(k?-19:9)+(k===2?7:0)
      }

      const edge=p*facing[a]+q*facing[b]+r*facing[c]
      buffer[i*4+3]=Math.abs(u/tw-.5)<.23?255:Math.min(255,Math.max(0,(edge+.008)*2650))
    }
  }
  function warp(pressure){
    pos.set(rest);red.fill(0)
    if(!pressure||!pressure.force)return
    const {target,force,travel}=pressure,id=index(target.x,target.y),k=id*3
    const left=Math.max(0,id%(cols+1)-20),right=Math.min(cols,id%(cols+1)+20)
    const row=Math.floor(id/(cols+1))
    for(let j=row-13;j<=row+13;j++)for(let col=left;col<=right;col++){
      const i=j*(cols+1)+col,m=i*3
      const x=rest[m]-rest[k],y=rest[m+1]-rest[k+1],z=rest[m+2]-rest[k+2]
      const d=x*x+y*y+.3*z*z
      if(d>.021)continue
      const core=Math.exp(-d/.00042),pad=Math.exp(-d/.0036),rim=Math.exp(-d/.0016)

      const depth=force*(target.tool==='ring'?.029*core-.038*rim+.007*pad:
        target.tool==='vacuum'?.024*rim-.007*pad:.015*core+.006*rim)
      const squeeze=target.tool==='ring'?-.17*rim*force:0
      pos[m]+=depth*normal[k]+x*squeeze+(target.tool==='vacuum'?travel*.013*rim*force:0)
      pos[m+1]+=depth*normal[k+1]+y*squeeze+(target.tool==='tweezers'?.017*rim*force:0)
      pos[m+2]+=depth*normal[k+2]
      red[i]=pad*force
    }
  }
  return function paint(bitmap,cam,points,pressure=null){
    w=bitmap.width;h=bitmap.height;buffer=bitmap.data;buffer.fill(0)
    if(zBuffer?.length!==w*h)zBuffer=new Float32Array(w*h)
    zBuffer.fill(-Infinity)
    const rad=Math.PI/180,ca=Math.cos(cam.yaw*rad),sa=Math.sin(cam.yaw*rad)
    const cb=Math.cos(cam.pitch*rad),sb=Math.sin(cam.pitch*rad)
    const scale=Math.min(w*1.04,h*1.016)
    const size=scale*(cam.zoom+.32*sa*sa*(3-cam.zoom)/2)
    const ox=w*.5+cam.panX*scale-.06*sa*size
    const oy=h*.5+cam.panY*scale+.16*sb*size
    warp(pressure)
    for(let i=0;i<count;i++){
      const j=i*3, x=pos[j],y=pos[j+1],z=pos[j+2],front=z*ca-x*sa
      X[i]=ox+(x*ca+z*sa)*size;Y[i]=oy-(y*cb+front*sb)*size;Z[i]=front*cb-y*sb
      let nx=normal[j],ny=normal[j+1],nz=normal[j+2]
      if(red[i]){
        const l=j-3,r=j+3,up=j+3*(cols+1),dn=j-3*(cols+1)
        const ax=pos[r]-pos[l],ay=pos[r+1]-pos[l+1],az=pos[r+2]-pos[l+2]
        const bx=pos[up]-pos[dn],by=pos[up+1]-pos[dn+1],bz=pos[up+2]-pos[dn+2]
        nx=ay*bz-az*by;ny=az*bx-ax*bz;nz=ax*by-ay*bx
        const len=Math.hypot(nx,ny,nz)||1
        nx/=len;ny/=len;nz/=len
      }
      const sx=nx*ca+nz*sa,sz=nz*ca-nx*sa,sy=ny*cb+sz*sb,f=sz*cb-ny*sb
      facing[i]=f
      const diffuse=Math.max(0,-.34*sx+.42*sy+.84*f)
      let gloss=Math.max(0,-.174*sx+.235*sy+.956*f)
      for(let l=0;l<6;l++)gloss*=gloss
      const side=1-Math.min(1,Math.max(0,f)*2)
      lit[i]=.811+.205*diffuse+.069*gloss-.152*side*side
      if(faceId===2)lit[i]=.88+.047*Math.round(diffuse*3)
      if(faceId===3)lit[i]+=.18*gloss
    }
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const a=(cols+1)*j+i,b=a+cols+1
      triangle(a,a+1,b);triangle(b,a+1,b+1)
    }
    return points.map(t=>{
      const i=index(t.x,t.y),x=X[i],y=Y[i],j=3*i
      const visible=x>1&&x<w-1&&y>1&&y<h-1&&facing[i]>.12&&
        Z[i]+.006+2/size>=zBuffer[Math.round(y)*w+Math.round(x)]
      return {...t,x,y,z:Z[i],visible,facing:facing[i],size,
        nx:normal[j]*ca+normal[j+2]*sa,ny:-(normal[j+1]*cb+(normal[j+2]*ca-normal[j]*sa)*sb)}
    })
  }
}

function strokeRing(ctx,x,y,r,color,w,f=1){
 ctx.beginPath()
 ctx.arc(x,y,r,-Math.PI/2,-Math.PI/2+Math.PI*2*f)
 ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()
}
function soften(ctx,x,y,r,stops){
 const fill=ctx.createRadialGradient(x,y,0,x,y,r)
 stops.forEach(([pos,color])=>fill.addColorStop(pos,color))
 ctx.fillStyle=fill;ctx.fillRect(x-r,y-r,r*2,r*2)
}
function tipVector(p,reveal,travel){
 const k=p.r*(p.tool==='tweezers'?.75:0)
 const length=p.type==='filament'?1.48:p.type==='deep'?1.23:p.type==='white'?.69:p.opened?.8:1
 const h=p.r*length*(3.75+(p.id.charCodeAt(p.id.length-1)%5)*.23)*reveal+k
 return [p.nx*h*.82+travel*reveal*p.r*1.4,h*(p.ny*.35-.91)]
}
function plug(ctx,p,progress=0,travel=0,lift=0,fade=1){
 const {r,tool}=p,light=tool==='vacuum',tan=tool==='tweezers'
 ctx.save()
 ctx.translate(p.x,p.y)
 const dome=p.type==='closed'&&!p.opened
 const deep=p.type==='deep',double=p.type==='stubborn'&&!p.opened
 if(!lift){
   const spread=r*(1.92+progress*.43)
   soften(ctx,0,0,spread,[[0,'#351709e0'],[.37,'#59311fd0'],[.51,'#9d553958'],[.65,'#f49a7636'],[.77,'#ffd3b550'],[1,'#d6866700']])
   if(deep){
     soften(ctx,0,0,r*1.5,[[0,'#140e0efe'],[.62,'#452420c4'],[.88,'#79483940'],[1,'#fff0d500']])
     strokeRing(ctx,0,r*.09,r*1.14,'#ffc49c9a',r*.13)
   }
   if(dome||light){
     const d=r*(dome?1.55:1.26)
     soften(ctx,0,0,d,[[0,dome?'#eeb393':'#ffecbf'],[.53,dome?'#edb492':'#ffe7bb'],[.82,'#c57857a1'],[1,'#ea907200']])
     soften(ctx,-r*.25,-r*.39,d*.75,[[0,'#fff2dcde'],[.42,'#ffe2c777'],[1,'#ffdabe00']])
     if(dome&&!progress){ctx.restore();return}
   }
   if(progress)soften(ctx,.19*r,.25*r,r,[[0,'#28150dc0'],[1,'#33140100']])
 }
 ctx.globalAlpha*=fade
 const [dx,dy]=tipVector(p,progress,travel)
 const rootX=dx*lift*.65,rootY=dy*lift*.65
 if(progress||tan){
   const tube=ctx.createLinearGradient(0,0,dx,dy)
   tube.addColorStop(0,'#9f5b35');tube.addColorStop(.24,'#ffdeb1');tube.addColorStop(.82,'#ebbc84');tube.addColorStop(1,'#a8673b')
   const sx=rootX*.35+dx*.23+r*(p.type==='filament'?1.45:.32),sy=rootY*.35+dy*.64
   const w=r*(.53-.13*progress)*(p.type==='filament'?.72:1)
   ctx.beginPath();ctx.moveTo(rootX-w,rootY)
   ctx.quadraticCurveTo(sx-r*.4,sy,dx-r*.68,dy)
   ctx.lineTo(dx+r*.68,dy)
   ctx.quadraticCurveTo(sx+r*.67,sy,rootX+w,rootY)
   ctx.quadraticCurveTo(rootX,rootY+w,rootX-w,rootY)
   ctx.lineCap='round';ctx.shadowColor='#62290780';ctx.shadowBlur=r*.7;ctx.shadowOffsetY=r*.4
   ctx.fillStyle=tube;ctx.fill();ctx.shadowColor='transparent'
   ctx.beginPath();ctx.moveTo(rootX-.1*r,rootY);ctx.quadraticCurveTo(sx-.16*r,sy,dx-.21*r,dy)
   ctx.strokeStyle='#fff5cf80';ctx.lineWidth=r*.21;ctx.stroke()
 }
 ctx.translate(dx,dy)
 if(double){
   soften(ctx,.47*r,.13*r,1.18*r,[[0,'#23100b'],[.59,'#331e16'],[.8,'#71412aff'],[1,'#ad5a3000']])
   ctx.translate(-r*.38,-r*.18)
 }
 if(deep)ctx.scale(.73,.73)
 if(light){
   soften(ctx,0,0,r*.91,[[0,'#fffeef'],[.75,'#fff5d3'],[1,'#ffca91a0']])
 }
 ctx.rotate(Math.atan2(p.ny,p.nx))
 ctx.scale((.66+.34*p.facing)*(.73+.11*progress),.79+.1*progress)
 const a=ctx.createRadialGradient(-r*.31,-r*.4,.1,0,0,r*1.1)
 a.addColorStop(0,light?'#ffffff':tan?'#d6a578':'#87644f')
 a.addColorStop(.27,light?'#fff8e4':tan?'#ac6e3e':'#56392b')
 a.addColorStop(.8,light?'#edd0a3':tan?'#6f3724':'#2f1d1a')
 a.addColorStop(1,'#652f21')
 ctx.beginPath()
 for(let i=0;i<24;i++){
  const angle=Math.PI*i/12,dist=r*(.92+.06*Math.sin(5*angle+p.id.length)+.06*Math.cos(7*angle+p.id.at(-1)*1))
  ctx.lineTo(Math.cos(angle)*dist,Math.sin(angle)*dist)
 }
 ctx.closePath();ctx.fillStyle=a;ctx.fill()
 if(tan)soften(ctx,-.25*r,-.31*r,.58*r,[[0,'#fff2b2fa'],[1,'#f3994100']])
 ctx.restore()
}
function metal(ctx,r,tint=false){
 const fill=ctx.createLinearGradient(-r,0,r,0)
 const shades=tint?['#9c4655','#ee7c91','#ffd1c7','#ff9e9f','#de657e','#9f415b']:['#36404d','#bccddd','#fafaff','#abb6bd','#7d8b94','#3b454d']
 shades.forEach((v,i)=>fill.addColorStop(i/(shades.length-1),v))
 return fill
}
function markSkin(ctx,p,faceId){
 const r=Math.max(10,p.r*2.55)
 ctx.save();ctx.translate(p.x,p.y);ctx.scale(.7+.3*p.facing,1)
 soften(ctx,0,0,r,[[0,'#802022e8'],[.17,'#a52b369c'],[.41,faceId===1?'#ff686da6':'#df455694'],[.75,'#ea4b532e'],[1,'#d12e4300']])
 strokeRing(ctx,0,0,r*.32,'#a6334399',1.4)
 ctx.restore()
}
function residue(ctx,p){
 soften(ctx,p.x,p.y,p.r*1.65,[[0,'#783719b0'],[.46,'#dd8e4296'],[.72,'#ffcb718d'],[1,'#ffbd6d00']])
 strokeRing(ctx,p.x,p.y,p.r*1.19,'#ffdf99',1.3,.7)
}
function equipment(ctx,p,drag,f,release=0,band=null){
 const travel=clamp(drag.dx/drag.distance,-1,1),[dx,dy]=tipVector(p,f,travel)
 const x=p.x,y=p.y,r=p.r,tilt=x>ctx.canvas.clientWidth*.72?-1:1
 ctx.save();ctx.translate(x,y)
 ctx.globalAlpha=1-release
 ctx.shadowColor='#61352778';ctx.shadowBlur=9;ctx.shadowOffsetY=6;ctx.shadowOffsetX=3
 ctx.lineJoin='round';ctx.lineCap='round'
 if(p.tool==='ring'){
   const radius=r*2.46+4
   ctx.translate(0,-release*radius*2);ctx.rotate(tilt*.71)
   ctx.fillStyle=metal(ctx,3);ctx.fillRect(-3,-radius-35,6,36)
   ctx.fillStyle=metal(ctx,9,true);ctx.fillRect(-9,-radius-260,18,228)
   ctx.fillStyle=metal(ctx,9);ctx.fillRect(-9,-radius-40,18,9)
   ctx.scale(.82+.18*p.facing,1)
   strokeRing(ctx,0,0,radius,'#504d50',5.4)
   ctx.shadowColor='transparent';strokeRing(ctx,0,-.6,radius,metal(ctx,radius),4.1)
   strokeRing(ctx,0,-1.5,radius,'#fff9ecb3',1.1)
 }else if(p.tool==='tweezers'){
   ctx.translate(dx,dy);ctx.rotate(tilt*.38)
   const gap=r*(.82-.25*f)
   for(const sign of [-1,1]){
     ctx.save();ctx.scale(sign,1)
     ctx.beginPath();ctx.moveTo(gap,1);ctx.lineTo(gap+12,-38);ctx.lineTo(11,-212)
     ctx.lineWidth=7;ctx.strokeStyle='#555463';ctx.stroke()
     ctx.lineWidth=4;ctx.shadowColor='transparent';ctx.strokeStyle='#d3d8e1';ctx.stroke()
     ctx.translate(-1,0);ctx.lineWidth=1.5;ctx.strokeStyle='#fff';ctx.stroke()
     ctx.beginPath();ctx.moveTo(gap+12,-44);ctx.lineTo(11,-212);ctx.strokeStyle='#ae99cf';ctx.lineWidth=10;ctx.stroke()
     ctx.restore()
   }
 }else{
   ctx.translate(dx*.4,dy*.45);ctx.rotate(-.55*tilt)
   ctx.fillStyle=metal(ctx,17);ctx.fillRect(-17,-198,34,159)
   ctx.fillStyle='#adfff76e';ctx.strokeStyle='#498887';ctx.lineWidth=1.4
   ctx.beginPath();ctx.moveTo(-13,-42);ctx.lineTo(13,-42);ctx.lineTo(22,0);ctx.lineTo(-22,0);ctx.closePath();ctx.fill();ctx.stroke()
   ctx.fillStyle='#52bcad';ctx.fillRect(-17,-54,34,7)
   ctx.scale(1,.71);strokeRing(ctx,0,0,21,'#defcfb',4)
 }
 ctx.restore()
 if(!release){
   const rr=Math.max(28,r*2.46+12)
   strokeRing(ctx,x,y,rr,'#42221c60',5)
   if(band){
     ctx.beginPath();ctx.arc(x,y,rr,Math.PI*(band.low/50-.5),Math.PI*(band.high/50-.5))
     ctx.strokeStyle='#60eda3';ctx.lineWidth=8;ctx.stroke()
     strokeRing(ctx,x,y,rr,band.pct>band.high?'#c2183c':'white',3,band.pct/100)
   }else strokeRing(ctx,x,y,rr,f>=.84?'#aefab1':'white',4,f)
 }
}

function paintCursor(canvas,tool){
 const g=canvas.getContext('2d')
 g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,120,120)
 g.save();g.translate(24,96);g.rotate(.67)
 g.lineCap='round';g.lineJoin='round'
 function grip(w,top,bottom,colors){
   const fill=g.createLinearGradient(-w,0,w,0)
   colors.forEach((s,i)=>fill.addColorStop(i/(colors.length-1),s))
   g.beginPath();g.roundRect(-w,top,w*2,bottom-top,Math.min(w,6))
   g.fillStyle=fill;g.fill();g.strokeStyle='#4c304c88';g.lineWidth=1;g.stroke()
 }
 if(tool==='ring'){
   g.fillStyle=metal(g,3);g.fillRect(-3,-44,6,33)
   grip(8,-107,-32,['#b63656','#ff8499','#ffe3df','#f97186','#ce405e'])
   for(let i=0;i<5;i++){g.fillStyle='#a1204155';g.fillRect(-7,-40-4*i,14,1.3)}
   strokeRing(g,0,0,11.5,'#3c3943',5.5)
   strokeRing(g,0,0,11.5,metal(g,12),3.7)
 }else if(tool==='tweezers'){
   for(const sign of [-1,1]){
     g.save();g.scale(sign,1)
     g.beginPath();g.moveTo(5,1);g.lineTo(12,-32);g.lineTo(6,-99);g.lineTo(0,-103)
     g.lineWidth=5;g.strokeStyle='#494058';g.stroke()
     g.lineWidth=3;g.strokeStyle='#eff4ff';g.stroke()
     g.translate(15,0);g.rotate(-.092)
     grip(5,-103,-31,['#7863b0','#d7bcff','#f3eaff','#9776d4'])
     g.restore()
   }
 }else{
   grip(14,-105,-32,['#267578','#81dcd1','#defffa','#6cc2b7','#307579'])
   g.fillStyle=metal(g,14);g.fillRect(-14,-41,28,10)
   g.beginPath();g.moveTo(-10,-31);g.lineTo(-14,-2);g.lineTo(14,-2);g.lineTo(10,-31);g.closePath()
   g.fillStyle='#b0fbf580';g.fill();g.strokeStyle='#2b696f';g.lineWidth=1.6;g.stroke()
   strokeRing(g,0,-70,5,'#f9ffff',3)
   g.scale(1,.72);strokeRing(g,0,0,14,'#33545b',5);strokeRing(g,0,0,14,'#b7fff7',3)
 }
 g.restore()
 strokeRing(g,24,96,1.8,'#40303b',2.6);strokeRing(g,24,96,1.5,'#fff',1.9)
}
function drawPad(ctx,x,y,r){
 ctx.save()
 soften(ctx,x,y,r*1.28,[[0,'#edfff980'],[.73,'#89f4eb66'],[.8,'#d4ffff98'],[1,'#36afb600']])
 strokeRing(ctx,x,y,r,'#efffffec',2.5)
 strokeRing(ctx,x,y,r*.86,'#ceffffa1',1.5)
 ctx.translate(x,y);ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.lineCap='round'
 for(let i=0;i<6;i++){
   ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,13)
   ctx.moveTo(-4,7);ctx.lineTo(0,10);ctx.lineTo(4,7);ctx.stroke()
 }
 ctx.restore()
}

const $=id=>document.getElementById(id)
const face=$('face'),c=face.getContext('2d',{alpha:false})
const base=document.createElement('canvas'), skin=base.getContext('2d')
const toolButtons=[...document.querySelectorAll('[data-tool]')]
const toolNames={ring:'Extractor',tweezers:'Tweezers',vacuum:'Vacuum'}
const spotNames={black:'Blackhead',deep:'Deep blackhead',closed:'Closed bump',white:'Whitehead',filament:'Long filament',stubborn:'Stubborn plug'}
const readyText=()=>toolNames[game.tool]+' · Hold and release in green'
const cursor=$('toolCursor')
let pointer=null,pad=null,returnView=null
function toolCursor(){
 const equipped=!!(pointer&&render&&!game.viewing&&!game.done&&!game.caring)
 face.classList.toggle('equipped',equipped)
 cursor.hidden=!equipped||dragger.active()?.kind==='tool'
 if(cursor.hidden)return
 if(cursor.dataset.tool!==game.tool){
   paintCursor(cursor,game.tool);cursor.dataset.tool=game.tool
 }
 const {x,y}=pointer
 cursor.style.transform='translate3d('+(x-24)+'px,'+(y-96)+'px,0) scale('+(x>width-88?-1:1)+','+(y<94?-1:1)+')'
}
function pointCursor(data){
 pointer=!data.touch&&data.x>=0&&data.y>=0&&data.x<width&&data.y<height?data:null
 toolCursor()
}
const modeButtons=[...document.querySelectorAll('[data-mode]')],faceButtons=[...document.querySelectorAll('[data-face]')]
const recordKey='pore-bloom-v3-'
const bestFor=mode=>{try{return Number(localStorage.getItem(recordKey+mode))||0}catch{return 0}}
const textures=[]
let lastPower=null,contactTip='',contactKind=''
function setFace(index){
 render=portrait(textures[index],index)
 cached=''
}
function gauge(p,pct,kind){
 const g=$('gauge')
 g.hidden=!p
 $('seek').hidden=!!p
 if(!p)return
 const band=zoneFor(p,game.expert)
 g.querySelector('strong').textContent=levels[p.level]+' · '+(p.opened?(p.type==='closed'?'Whitehead':'Raised plug'):spotNames[p.type])
 g.querySelector('span').textContent=band.low+'–'+band.high+'%'
 g.querySelector('b').textContent=pct+'%'
 g.style.setProperty('--low',band.low+'%')
 g.style.setProperty('--high',band.high+'%')
 g.style.setProperty('--strength',pct+'%')
 g.dataset.kind=kind
}
let render,bitmap,compression=null
const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches
const time=()=>performance.now()
let game=newSession('free',randomBoard()), rival=null, fx=null, points=[], cached='',frameId=0, repaint=0
let width=0,height=0,dpr=1,notice='',until=0,currentHint='',sound=true,audio=null
const visibleSpot=()=>hasVisibleSpot(points,game,cam.yaw)
const dragger=createInput(()=>game,hit,()=>({width,height}),feedback,visibleSpot)
const cam=dragger.camera
function cue(pitch){
  if(!sound||!audio)return
  const at=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain()
  osc.frequency.setValueAtTime(pitch,at)
  osc.frequency.exponentialRampToValueAtTime(.43*pitch,at+.115)
  gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.083,at+.01)
  gain.gain.exponentialRampToValueAtTime(.0001,at+.145)
  osc.connect(gain).connect(audio.destination);osc.start();osc.stop(at+.16)
}
function initSound(){
  if(!sound)return
  try{
    audio??=new (window.AudioContext||window.webkitAudioContext)()
    if(audio.state==='suspended')audio.resume().catch(()=>{})
  }catch{}
}
function say(s,duration=1750,keep=false){if(!keep)lastPower=null;contactTip='';contactKind='';notice=s;until=time()+duration;request()}

function feedback(kind,t,delta,drag){
  if(kind==='wrong'){say('Try '+toolNames[t.tool]+' on this spot');contactTip='Use '+toolNames[t.tool];contactKind=kind;return}
  if(kind==='cleared'){
    const more=t.cooled===1?'Skin soothed':game.timed?'Soothe after the round':'Before & after → Soothe skin'
    say('Already clear · '+more,2450)
    contactTip='Already clear';contactKind=kind;return
  }
  if(kind==='steady'){say('Stay on this spot to start');contactTip='Hold still';contactKind=kind;return}
  if(kind==='empty'){
    say('Hold, then slide onto a spot')
    contactTip='Hold and slide';return
  }
  if(kind==='cancel'){say('Hold steady on a spot');return}
  if(kind==='opened'){
    cue(590);say((drag.target.type==='closed'?'Opened · Finish with Vacuum':'Loosened · Finish with Tweezers'),2900)
    contactTip='Use '+toolNames[t.model.tool];contactKind=kind;return
  }
  const model=drag.target
  lastPower={p:{...model,left:drag.left},kind,pct:powerOf(drag,drag.end)}
  if(kind==='miss'){cue(175);say(!drag.stroke?'Hold a little longer':model.tool==='tweezers'?'Missed · Pull straight up':model.tool==='vacuum'?'Missed · Sweep sideways':'Tap was too light');return}
  if(kind==='partial'){
    cue(275);say('Too light · '+Math.round(model.left*100)+'% left. Try again.',1450,true);return
  }
  fx={...t,points:delta,time:time(),drag}
  cue(kind==='mark'?185:delta===50?1000:780)
  say(kind==='mark'?'Too strong · Mark left  −20  (net +'+delta+')':(kind==='perfect'?'Perfect!  +':'Cleared  +')+delta,kind==='mark'?1750:950,true)
}
function hit(x,y,touch){
  return findSpot(points,game,cam.yaw,x,y,touch,true)
}
function resize(){
  pad=null;dragger.cancel();compression=null
  const r=face.getBoundingClientRect()
  width=Math.max(1,r.width);height=Math.max(1,r.height)
  if(pointer)pointCursor(eventData(pointer))
  else toolCursor()
  dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt(1850000/(width*height)))
  face.width=Math.round(width*dpr);face.height=Math.round(height*dpr)
  cached='';fx=null;request()
}
function refresh(moving,force=null){
  const scale=Math.min(dpr,Math.sqrt((moving?220000:1450000)/(width*height)))
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
  const key=[w,h,cam.yaw,cam.pitch,cam.zoom,cam.panX,cam.panY,force?.target.id,force?.force,force?.travel].join('|')
  if(key===cached)return
  cached=key
  if(base.width!==w||base.height!==h||!bitmap){base.width=w;base.height=h;bitmap=skin.createImageData(w,h)}
  points=render(bitmap,cam,game.spots,force).map(p=>({...p,x:p.x*width/w,y:p.y*height/h,
     r:clamp(p.size*width/w*.0123,4.6,17)*sizes[p.level],model:game.spots.find(v=>v.id===p.id)}))
  skin.putImageData(bitmap,0,0)
}
function pressure(now,active,f){

  if(active?.kind==='tool'){
    const elapsed=now-active.now
    compression={target:active.target,force:Math.min(1,.19+.54*f+.28*(1-Math.exp(-elapsed/60))),
      travel:clamp(active.dx/active.distance,-1,1),now,drag:active}
    return compression
  }
  if(!compression)return null
  const t=Math.max(0,now-compression.now)
  if(t>260||quiet||active||game.viewing){compression=null;return null}
  return {...compression,force:compression.force*Math.cos(t/47)*Math.exp(-t/65)}
}
function draw(now){
  frameId=0
  if(!render||!width)return
  dragger.frame(now)
  if(game.done&&!game.viewing&&!game.caring)compare()
  toolCursor()
  const active=dragger.active(),working=active?.kind==='tool',before=game.viewing
  if(working)contactTip=contactKind=''
  const raw=dragger.progress(now),pct=Math.round(raw*100),band=working?zoneFor(active.target,game.expert):null
  const f=working?Math.min(1,Math.pow(pct/band.center,1.2)*.9):0
  if(active?.kind==='orbit'||(dragger.busy()&&!active))fx=null
  const force=pressure(now,active,raw)
  refresh(!!force||dragger.busy()||now<repaint,force)
  c.setTransform(face.width/width,0,0,face.height/height,0,0)
  const wash=c.createLinearGradient(0,0,width,height)
  wash.addColorStop(0,'#b6a6ab');wash.addColorStop(.57,'#efe5e0');wash.addColorStop(1,'#c5b5be')
  c.fillStyle=wash;c.fillRect(0,0,width,height);c.drawImage(base,0,0,width,height)
  let contact
  const radius=clamp(Math.min(width,height)*.19,38,94)
  if(game.caring&&pad){
    coolArea(game,points,pad,radius,now-pad.at);pad.at=now
  }
  for(const p of points){
    const m=p.model
    const visibility=game.caring&&!m.left?1:exposure(p,cam.yaw)
    if(visibility<=0)continue
    const selected=working&&p.id===active.target.id
    if(selected)contact=p
    const current=()=>{
      if(!m.left){
        c.save()
        if(game.caring&&m.cooled<1){
          c.globalAlpha=1-m.cooled
          soften(c,p.x,p.y,Math.max(19,p.r*3.2),[[0,'#ef5d79da'],[.5,'#fc5b769a'],[1,'#f73a4900']])
          strokeRing(c,p.x,p.y,Math.max(12,p.r*1.85),'#fff3ebe0',2,1-m.cooled)
        }
        c.globalAlpha=visibility*(1-m.cooled*.88)
        if(m.marked)markSkin(c,p,game.faceId)
        else soften(c,p.x,p.y,p.r*2.3,[[0,'#96282066'],[.45,'#fb635847'],[1,'#ed403200']])
        c.restore()
      }
      if(m.left){
        const r=p.r*(.44+.56*m.left)
        if(m.left<1)residue(c,p)
        c.save()
        c.globalAlpha=visibility
        plug(c,{...p,r,tool:m.tool,opened:m.opened},selected?f:0,selected?force.travel:0)
        c.restore()
      }
    }
    if(before){
      const edge=width*Number($('split').value)/100
      c.save();c.beginPath();c.rect(0,0,edge,height);c.clip();c.globalAlpha=visibility;plug(c,{...p,tool:m.originalTool,opened:false});c.restore()
      c.save();c.beginPath();c.rect(edge,0,width-edge,height);c.clip();current();c.restore()
      continue
    }
    current()
    if(fx&&fx.id===p.id&&!quiet){
      const elapsed=now-fx.time
      if(elapsed<1400){
        c.save();c.globalAlpha=clamp(1-elapsed/1400,0,1)
        soften(c,p.x,p.y,p.r*3,[[0,'#86302477'],[.21,'#ffe1b088'],[.35,'#e0564160'],[1,'#ed403200']]);c.restore()
      }
      if(elapsed<270&&!working){
        const v=clamp(elapsed/270,0,1),travel=clamp(fx.drag.dx/fx.drag.distance,-1,1)
        const released={...p,tool:fx.drag.target.tool,opened:fx.drag.target.opened}
        plug(c,released,1+v*.9,travel,v,1-v*v)
        if(!pointer)equipment(c,released,fx.drag,1+v*.9,v)
      }
      if(elapsed<620){
        const v=elapsed/620
        c.save();c.globalAlpha=clamp(1-v*v,0,1)
        strokeRing(c,p.x,p.y,6+24*v,'#fffaea',2.2*(1-v))
        c.font='bold 17px system-ui';c.textAlign='center'
        c.fillStyle='#562136';c.fillText('+'+fx.points,p.x,p.y-21-v*36);c.restore()
      }
    }
  }
  if(contact){
    equipment(c,{...contact,tool:active.target.tool,opened:active.target.opened},active,f,0,{...band,pct})
    if(active.touch){
      const radius=Math.min(width*.13,height*.16,52)
      const x=clamp(contact.x,radius+6,width-radius-6),d=2.25*radius
      const y=clamp(contact.y>d?contact.y-d:contact.y+d,radius+3,height-radius-3)
      const size=radius*1.22
      c.save();c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.clip()
      c.drawImage(face,(contact.x-size/2)*dpr,(contact.y-size/2)*dpr,size*dpr,size*dpr,x-radius,y-radius,2*radius,2*radius)
      c.restore();strokeRing(c,x,y,radius,'white',3)
    }
  }
  if(game.caring&&pad)drawPad(c,pad.x,pad.y,radius)
  const level=working?resolveMove(active.target,pct,game.expert):''
  const waiting=active?.kind==='seek'&&active.reported
  const explore=!before&&!game.done&&!game.caring&&!working&&!visibleSpot()
  const nextView=cam.locked?'Unlock the view':cam.zoom>1?'Zoom out':'Turn the face'
  const contactNote=!before&&!game.caring&&!working&&(waiting||now<until)?contactTip:''
  const clearedNote=contactNote&&contactKind==='cleared'
  const label=explore&&!clearedNote?nextView:contactNote
  const dial=working?(pct<band.low?'More':pct<=band.high?'Release':'Too strong')+' · '+pct+'%':''
  write('dragLabel',dial||label||'Drag to turn')
  $('dragLabel').parentNode.dataset.state=working?level:contactNote&&(contactKind==='wrong'||contactKind==='opened')?'notice':label?'guide':''
  const previous=lastPower&&!working&&now<until
  if(!before){
    if(working)gauge(active.target,pct,level)
    else if(previous)gauge(lastPower.p,lastPower.pct,lastPower.kind)
    else gauge(null)
  }
  $('hint').dataset.kind=working?level:previous?lastPower.kind:''
  const instruction=game.caring?(carePercent(game)===100?'Skin soothed · Nice work!':'Hold or glide over pink patches'):
    working?(pct<band.low?(!active.stroke?'Hold a little longer':game.tool==='tweezers'?'Pull a little higher':'Swipe a little further'):
    pct>band.high?(!active.stroke?'Too strong · Release':'Too strong · Ease back'):level==='perfect'?'Perfect • Release now!':'Release now!'):
    explore&&!previous&&!clearedNote?'No more spots in view · '+nextView:
    waiting||now<until?notice:readyText()
  if(instruction!==currentHint)$('tip').textContent=currentHint=instruction
  updateUI(explore)
  clearTimeout(draw.next)
  if(working||pad&&carePercent(game)<100||active?.kind==='seek'&&(!active.aiming||active.pending)||force||(!quiet&&fx&&now-fx.time<1400&&!before)||now<repaint)request()
  else if(game.timed&&game.started!==null&&!game.done)draw.next=setTimeout(request,Math.min(150,60000-game.elapsed))
  else if(now<until)draw.next=setTimeout(request,Math.ceil(until-now)+8)
}
function request(){if(!frameId)frameId=requestAnimationFrame(draw)}
function write(id,value){const el=$(id);if(el.textContent!==String(value))el.textContent=value}
function pressed(b,flag){if(b.getAttribute('aria-pressed')!==String(flag))b.setAttribute('aria-pressed',String(flag))}

function updateUI(explore){
  const n=game.cleared.size
  if(game.caring){
    const pct=carePercent(game)
    $('coolMeter').value=pct
    write('seek',pct+'% soothed')
  }else if(explore)write('seek',cam.locked?'Tap the lock to turn':cam.zoom>1?'Use − or pinch to zoom out':'Drag a cheek to see both sides')
  else write('seek',game.tool==='ring'?'Dark spots or peach bumps':game.tool==='tweezers'?'Raised amber tips':'Pearly white dots')
  write('count',n);write('total',' / '+game.spots.length);write('pt',game.points)
  $('meter').style.setProperty('--amount',100*n/game.spots.length+'%')
  for(const b of modeButtons)pressed(b,b.dataset.mode===game.mode)
  for(const b of faceButtons){pressed(b,Number(b.dataset.face)===game.faceId);b.disabled=game.mode==='pk'&&!!rival&&!game.done}
  write('marks',game.marks+(game.expert?' / 3':''))
  $('marks').toggleAttribute('data-empty',!game.marks)
  write('residue',game.spots.filter(p=>p.left>0&&p.left<1).length)
  write('best',bestFor(game.mode)||'–')
  write('modeTitle',game.mode==='pk'?(rival?(rival.remote?'Beat '+rival.points:'P2 · Beat '+rival.points):'PK · Player 1'):modeNames[game.mode])
  $('join').hidden=game.mode!=='pk'||game.started!==null||!!rival||game.viewing
  for(const b of toolButtons)pressed(b,b.dataset.tool===game.tool)
  pressed($('lock'),cam.locked)
  $('closer').disabled=cam.locked||cam.zoom>=3
  $('farther').disabled=cam.locked||cam.zoom<=1
  $('clock').hidden=!game.timed||game.viewing||game.caring
  if(game.timed){
    const seconds=Math.ceil((DURATION-game.elapsed)/1000)
    write('clock',game.started===null?'Ready':seconds+'s')
    $('clock').classList.toggle('late',seconds<=10)
  }
  $('game').classList.add('loaded')
}
function compare(){
  dragger.cancel();game.viewing=true;fx=compression=null
  $('split').value=50;splitChange()
  const complete=game.cleared.size===game.spots.length
  if(game.done){cam.locked=false;dragger.aim()}
  const grade=gradeFor(game.points,game.spots.length)
  const lost=game.expert&&game.marks>=3
  if(game.done&&!lost&&game.points>bestFor(game.mode)){
    try{localStorage.setItem(recordKey+game.mode,String(game.points))}catch{}
  }
  let title=lost?'Three marks · Try again':!game.done?'Your progress':!complete?'Time’s up':game.marks?'Round complete':'All clear!'
  if(rival&&game.timed){
    const diff=compareScores(rival,resultOf(game))
    title=(diff===0?'Draw':rival.remote?(diff>0?'Friend wins':'You win'):(diff>0?'Player 1 wins':'Player 2 wins'))+' · '+rival.points+' to '+game.points
  }
  write('grade',title)
  write('detail','Grade '+grade+' · '+game.points+' / '+game.spots.length*50+' pts')
  write('breakdown','First try '+game.first+' · Precise '+game.steady+' · Light '+game.partials+' · Marks '+game.marks+(game.marks?' (−'+game.marks*20+')':''))
  $('shareScore').hidden=!game.timed
  $('soothe').hidden=!game.cleared.size||carePercent(game)===100
  $('resume').hidden=game.done
  $('duel').hidden=!game.timed||!!rival
  toggleView(true)
}
function setCare(enabled){
  game.caring=enabled
  pad=null
  $('game').classList.toggle('caring',enabled)
  $('carePanel').hidden=$('coolTip').hidden=!enabled
  face.ariaLabel=enabled?'Hold or glide over pink patches to soothe skin':faceLabel
}
const faceLabel=face.getAttribute('aria-label')
$('soothe').onclick=()=>{
  returnView={...cam}
  dragger.aim();cam.locked=true
  until=0;lastPower=null;game.viewing=false
  setCare(true)
  $('results').hidden=$('compare').hidden=true
  $('tipBox').hidden=false
  toolCursor();request()
}
$('endCare').onclick=()=>{
  setCare(false)
  Object.assign(cam,returnView)
  $('soothe').hidden=carePercent(game)===100
  toggleView(true)
}
function toggleView(v){
  setCare(false)
  game.viewing=v
  for(const id of ['tipBox','playbar'])$(id).hidden=v
  for(const id of ['compare','results'])$(id).hidden=!v
  $('finish').hidden=game.timed
  $('timerTip').hidden=!game.timed&&!game.expert
  write('objective',game.expert?'Third mark ends the round':game.mode==='pk'?'60s each · Same face and pores':'Clear 20 in 60 seconds')
  request()
}
function splitChange(){$('compare').style.setProperty('--pos',$('split').value+'%');request()}
function play(mode,previous=null,index=game.faceId){
  if(!render)return
  lastPower=null
  if(previous)index=previous.faceId
  if(index!==game.faceId)setFace(index)
  rival=previous
  const code=previous?.code||randomBoard()
  game=newSession(mode,code,index)
  cam.locked=false;dragger.aim();cached='';fx=compression=null;until=0
  toggleView(false)
  if(game.mode==='pk')say(previous?'Your turn · Same layout':'Player 1 · Pass the device after your turn',2200)
  else if(game.timed)say('Timer starts on your first target',1800)
  else if(game.expert)say('Narrow green zone · Avoid three marks',1900)
  else say(roster[index]+' · Hold and release in green',1200)
}
function message(title,body,action=null){
 dragger.cancel();request()
 write('title',title);write('body',body)
 $('cancel').hidden=!action
 $('ok').querySelector('span').textContent=action?'Restart':'Got it'
 $('ok').onclick=()=>{$('sheet').close();action?.()}
 $('sheet').showModal()
}
function restart(mode,index=game.faceId){
 const begin=()=>play(mode,null,index)
 if(!game.done&&(game.started!==null||!!rival))message('Start over?','This ends your current round and any active match.',begin)
 else begin()
}
function codeSheet(sharing){
 const input=$('battleCode')
 input.readOnly=sharing
 input.value=sharing?challengeCode(game):''
 write('codeTitle',sharing?'Share your round':'Play a friend')
 write('codeText',sharing?'Send this code to a friend. They can select Friend PK and enter it to play the same board.':'Paste a code from a completed Rush or PK round. You will play the same face and targets.')
 write('codeInfo','')
 $('useCode').querySelector('span').textContent=sharing?'Copy code':'Play this board'
 $('codeSheet').showModal()
 input.focus();input.select()
 $('useCode').onclick=async()=>{
   if(sharing){
     try{await navigator.clipboard.writeText(input.value);write('codeInfo','Copied')}
     catch{input.select();write('codeInfo','Use Copy on the selected text.')}
   }else{
     const match=parseCode(input.value)
     if(!match){write('codeInfo','Check the code and try again.');return}
     $('codeSheet').close();play('pk',match)
   }
 }
}
$('join').onclick=()=>codeSheet(false)
$('shareScore').onclick=()=>codeSheet(true)
$('battleCode').onkeydown=e=>{if(e.key==='Enter')$('useCode').click()}
function choose(tool){
 if(game.viewing||game.caring||game.done)return
 dragger.cancel();game.tool=tool;lastPower=null
 toolCursor();say(readyText(),750)
}
function zoom(value,x=.5,y=.5){
 if(cam.locked||dragger.busy())return
 dragger.setZoom(value,x,y)
 repaint=time()+110
 say(''+cam.zoom.toFixed(1)+'×',600)
}
function eventData(e){
 const r=face.getBoundingClientRect()
 return {id:e.pointerId,clientX:e.clientX,clientY:e.clientY,x:e.clientX-r.left,y:e.clientY-r.top,touch:e.pointerType==='touch',orbit:e.button===2||e.shiftKey}
}
function stop(){pointer=pad=null;dragger.cancel();toolCursor();request()}
face.addEventListener('pointerenter',e=>pointCursor(eventData(e)))
face.addEventListener('pointerleave',()=>{pointer=null;toolCursor()})
face.addEventListener('pointerdown',e=>{
 if(!render)return
 lastPower=null
 if(e.button!==0&&e.button!==2)return
 e.preventDefault();face.setPointerCapture(e.pointerId);initSound()
 const data=eventData(e)
 contactTip=contactKind='';until=0
 if(game.caring){
   if(!pad&&e.button===0)pad={...data,at:time()}
 }else dragger.down(data,time())
 pointCursor(data);request()
})
face.addEventListener('pointermove',e=>{
 const data=eventData(e)
 pointCursor(data)
 if(game.caring){
   if(pad?.id===data.id){pad.x=data.x;pad.y=data.y;request()}
   return
 }
 if(dragger.busy()){
   dragger.move(data,time())
   if(dragger.active()?.moved){contactTip=contactKind='';until=0}
   request()
 }
})
for(const name of ['pointerup','pointercancel','lostpointercapture'])face.addEventListener(name,e=>{
 if(pad?.id===e.pointerId)pad=null
 const data=eventData(e)
 if(name==='pointerup'&&dragger.active()?.kind==='seek'&&dragger.active().id===e.pointerId){
   if(contactKind==='steady'){
     say('Hold, then slide onto a spot');contactTip='Hold and slide'
   }else if(contactTip)until=time()+2100
 }
 dragger.up(data,time(),name!=='pointerup')
 if(name==='pointercancel'){pointer=null;toolCursor()}
 else if(name==='pointerup')pointCursor(data)
 request()
})
face.addEventListener('contextmenu',e=>e.preventDefault())
face.addEventListener('wheel',e=>{
 if(e.ctrlKey)return
 e.preventDefault()
 const {x,y}=eventData(e)
 zoom(cam.zoom*Math.exp(-clamp(e.deltaY*(e.deltaMode===1?16:1),-240,240)*.002),x/width,y/height)
},{passive:false})
window.addEventListener('blur',stop)
document.addEventListener('visibilitychange',stop)
window.addEventListener('scroll',()=>{
 if(!pointer||dragger.busy())return
 const {clientX,clientY}=pointer
 if(document.elementFromPoint(clientX,clientY)!==face){pointer=null;toolCursor();return}
 pointCursor(eventData({clientX,clientY}))
},{passive:true})
window.addEventListener('resize',resize)
new ResizeObserver(resize).observe(face)
for(const b of toolButtons)b.onclick=()=>choose(b.dataset.tool)
for(const b of modeButtons)b.onclick=()=>{if(game.mode!==b.dataset.mode||game.done)restart(b.dataset.mode)}
for(const b of faceButtons)b.onclick=()=>{if(game.faceId!==+b.dataset.face)restart(game.mode,+b.dataset.face)}
$('scoreInfo').onclick=()=>{
 dragger.cancel();request()
 for(const mode of Object.keys(modeNames)){
   const high=bestFor(mode)
   write('high-'+mode,(high||'–')+' / '+(['pk','challenge'].includes(mode)?1000:600))
 }
 $('scores').showModal()
}
$('doneScores').onclick=()=>$('scores').close()
$('help').onclick=()=>message('Hold, then release in green','Pick a tool and hold on a spot. All three work without moving. Small spots need less time. Too little leaves residue. Too much leaves a mark.\nExtractor · Dark, deep or double caps and peach bumps. Finish an opened bump with Vacuum, or a loosened double cap with Tweezers.\nTweezers · Raised amber tips. Vacuum · White pearls. You can also pull up or sweep sideways.\nHold on clear skin, then slide onto a spot and pause. Pressure starts when you settle. Pink patches are already clear.\nDrag a cheek right away to turn. Pinch or scroll to zoom. Search both sides. Keys 1–3 switch tools. Precision ends at three marks. Rush and PK run for 60 seconds, even during help.\nAfter a clear, choose Soothe skin in results. Hold or slide on pink patches to fade redness. Your score stays fixed.')
$('cancel').onclick=()=>$('sheet').close()
$('sound').onclick=()=>{sound=!sound;pressed($('sound'),sound);if(sound){initSound();cue(800)}}
$('split').oninput=splitChange
$('finish').onclick=compare
$('again').onclick=()=>play(game.mode)
$('reset').onclick=()=>restart(game.mode)
$('duel').onclick=()=>play('pk',resultOf(game))
$('resume').onclick=()=>toggleView(false)
$('center').onclick=()=>{cam.locked=false;dragger.aim();say('Front view · Drag to rotate')}
$('lock').onclick=()=>{dragger.cancel();cam.locked=!cam.locked;say(cam.locked?'View locked':'View unlocked')}
$('closer').onclick=()=>zoom(cam.zoom+.4)
$('farther').onclick=()=>zoom(cam.zoom-.4)
window.addEventListener('keydown',e=>{
 if(game.caring||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||e.target.tagName==='INPUT')return
 const step={ArrowLeft:[-6,0],ArrowRight:[6,0],ArrowUp:[0,6],ArrowDown:[0,-6]}[e.key]
 if(step&&!cam.locked)dragger.aim(cam.yaw+step[0],cam.pitch+step[1],cam.zoom)
 else if(e.key==='Home')$('center').click()
 else if(['1','2','3'].includes(e.key))choose(toolButtons[Number(e.key)-1].dataset.tool)
 else if(e.key==='+'||e.key==='=')$('closer').click()
 else if(e.key==='-')$('farther').click()
 else return
 e.preventDefault();request()
})

function expand(state){
 $('game').classList.toggle('expanded',state)
 for(const item of document.querySelectorAll('header,.heading,.cast,main>article,main>.recap,footer'))item.inert=state
 document.body.classList.toggle('playing',state)
 pressed($('expand'),state)
 $('expand').ariaLabel=$('expand').title=state?'Exit expanded view':'Expand game'
 resize()
}
$('expand').onclick=()=>expand(!$('game').classList.contains('expanded'))
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&$('game').classList.contains('expanded'))expand(false)
})
function setup(){
 const path=location.hash.slice(1)
 if(Object.hasOwn(modeNames,path)&&path!==game.mode)restart(path)
 if([...Object.keys(modeNames),...Object.keys(toolNames)].includes(path))window.scrollTo({top:0,behavior:'instant'})
 if(Object.keys(toolNames).includes(path)){
   if(game.viewing||game.caring||game.mode!=='free')play('free')
   choose(path)
 }
}
async function loadSkin(){
 try{
  const [lin,atlas]=await Promise.all(['/media/blackheadgames-lin.webp','/media/blackheadgames-faces.webp'].map(async src=>{
    const img=new Image();img.src=src;await img.decode();return img
  }))
  for(let index=0;index<roster.length;index++){
    const img=index?atlas:lin,w=index?Math.floor(atlas.width/2):lin.width
    const scratch=document.createElement('canvas')
    scratch.width=scratch.height=w
    const ctx=scratch.getContext('2d')
    ctx.drawImage(img,index%2*w,Math.floor(index/2)*w,w,w,0,0,w,w)
    textures[index]=ctx.getImageData(0,0,w,w)
  }
  setFace(game.faceId)
  $('game').classList.remove('failed')
  resize();toggleView(false);setup()
  window.addEventListener('hashchange',setup)
 }catch(e){
   $('game').classList.add('failed')
   $('retry').hidden=false
   $('retry').onclick=()=>{ $('retry').hidden=true;loadSkin() }
 }
}
loadSkin()

})()