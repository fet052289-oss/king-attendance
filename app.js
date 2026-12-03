/* 國王才藝｜出勤打卡＋薪資（獨立網站版，資料存在 Supabase） */
'use strict';
const CFG = window.APP_CONFIG || {};

/* ================= 工具 ================= */
const P2=n=>String(n).padStart(2,'0');
const tp=ts=>{const d=new Date(ts+8*3600e3);return{date:d.getUTCFullYear()+'-'+P2(d.getUTCMonth()+1)+'-'+P2(d.getUTCDate()),min:d.getUTCHours()*60+d.getUTCMinutes()}};
const today=()=>tp(Date.now()).date;const nowMin=()=>tp(Date.now()).min;
const hm=m=>P2(Math.floor(m/60))+':'+P2(m%60);const tm=s=>{const[a,b]=s.split(':').map(Number);return a*60+b};
const pd=s=>s.split('-').map(Number);const fmt=ms=>new Date(ms).toISOString().slice(0,10);
const addD=(s,n)=>{const[y,m,d]=pd(s);return fmt(Date.UTC(y,m-1,d)+n*864e5)};
const dim=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
const addM=(s,n)=>{const[y,m,d]=pd(s);const i=y*12+m-1+n,ty=Math.floor(i/12),t2=i%12+1;return ty+'-'+P2(t2)+'-'+P2(Math.min(d,dim(ty,t2)))};
const wd=s=>{const[y,m,d]=pd(s);return new Date(Date.UTC(y,m-1,d)).getUTCDay()};const WD='日一二三四五六';
const eachD=(a,b)=>{const o=[];for(let d=a;d<=b;d=addD(d,1))o.push(d);return o};
const mRange=(y,m)=>[y+'-'+P2(m)+'-01',y+'-'+P2(m)+'-'+P2(dim(y,m))];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Math.round(n).toLocaleString('en-US');
const md=d=>+d.slice(5,7)+'/'+ +d.slice(8);
const ymOf=(y,m)=>y+'-'+P2(m);
const $=i=>document.getElementById(i);

/* ================= 狀態 ================= */
const SET_DEF={start:'10:00',end:'18:00',grace:10,defaultRadius:200,company:'皇藝文創有限公司',payday:5,sickMode:'half',holExtra:{},holOff:[]};
let SET={...SET_DEF};
let S={me:null,people:[],sites:[],punches:[],leaves:[],kv:{},months:new Set(),invite:''};
let UI={role:'emp',tab:'punch',msg:null,cal:null,pend:null,authMode:'login',busy:false,f:{}};
const fv=k=>esc(UI.f[k]||'');
const person=id=>S.people.find(p=>p.id===id)||(S.me&&S.me.id===id?S.me:null);
const pname=id=>person(id)?.name||'（已刪除）';
const isAdmin=()=>S.me&&S.me.role==='admin';

/* ================= 國定假日 ================= */
const HOL={
'2026-01-01':'開國紀念日（元旦）','2026-02-16':'春節（除夕）','2026-02-17':'春節（初一）','2026-02-18':'春節（初二）','2026-02-19':'春節（初三）','2026-02-20':'春節（小年夜補假）',
'2026-02-27':'和平紀念日（補假）','2026-04-03':'兒童節（補假）','2026-04-06':'清明節（補假）','2026-05-01':'勞動節','2026-06-19':'端午節',
'2026-09-25':'中秋節','2026-09-28':'教師節','2026-10-09':'國慶日（補假）','2026-10-26':'光復節（補假）','2026-12-25':'行憲紀念日',
'2027-01-01':'開國紀念日（元旦）','2027-02-04':'春節（小年夜）','2027-02-05':'春節（除夕）','2027-02-08':'春節（初三）','2027-02-09':'春節（初一補假）','2027-02-10':'春節（初二補假）',
'2027-03-01':'和平紀念日（補假）','2027-04-05':'清明節','2027-04-06':'兒童節（補假）','2027-04-30':'勞動節（補假）','2027-06-09':'端午節',
'2027-09-15':'中秋節','2027-09-28':'教師節','2027-10-11':'國慶日（補假）','2027-10-25':'光復節','2027-12-24':'行憲紀念日（補假）','2027-12-31':'開國紀念日（補假）'};
const holName=d=>(SET.holOff||[]).includes(d)?null:((SET.holExtra||{})[d]||HOL[d]||null);
const isWeekday=d=>wd(d)>=1&&wd(d)<=5;const isWork=d=>isWeekday(d)&&!holName(d);

/* ================= 特休（勞基法第 38 條，週年制） ================= */
const daysFor=y=>y<1?0:y<2?7:y<3?10:y<5?14:y<10?15:Math.min(30,15+y-9);
const periodAt=(h,n)=>n===0?{n,start:addM(h,6),end:addD(addM(h,12),-1),days:3}:{n,start:addM(h,12*n),end:addD(addM(h,12*(n+1)),-1),days:daysFor(n)};
function periods(h,t){const o=[];if(!h)return o;for(let n=0;n<80;n++){const p=periodAt(h,n);if(p.start>t)break;o.push(p)}return o}
const curPeriod=pid=>{const l=periods(person(pid)?.hire,today()).pop();return l&&today()<=l.end?l:null};
const dd=h=>+(h/8).toFixed(2)+' 日';

/* ================= 出勤判定 ================= */
const UN={day:'全日',half_am:'上半日（10:00~14:00）',half_pm:'下半日（14:00~18:00）'};const MIDDAY=840,BRK=[720,780];
const shift=()=>({s:tm(SET.start),e:tm(SET.end),g:+SET.grace});
const workMin=(a,b)=>{const{s,e}=shift();return[[s,BRK[0]],[BRK[1],e]].reduce((t,[x,y])=>t+Math.max(0,Math.min(b,y)-Math.max(a,x)),0)};
function intervals(l,d){if(d<l.start||d>l.end||!isWork(d))return[];const{s,e}=shift();return l.unit==='day'?[[s,e]]:l.unit==='half_am'?[[s,MIDDAY]]:[[MIDDAY,e]]}
const leaveDaysOn=(l,d)=>!intervals(l,d).length?0:l.unit==='day'?1:0.5;
const validPunches=(pid,d)=>S.punches.filter(p=>p.pid===pid&&p.date===d&&p.review!=='rejected');
function evalDay(d,pid){
  const t=today(),{s,e,g}=shift(),ps=validPunches(pid,d);
  const ins=ps.filter(p=>p.type==='in'),outs=ps.filter(p=>p.type==='out'),vis=ps.filter(p=>p.type==='visit');
  const lv=S.leaves.filter(l=>l.pid===pid&&l.status==='approved'&&d>=l.start&&d<=l.end),plv=S.leaves.filter(l=>l.pid===pid&&l.status==='pending'&&d>=l.start&&d<=l.end&&isWork(d));
  const iv=lv.flatMap(l=>intervals(l,d));
  const o={st:'normal',late:0,early:0,work:0,vis:vis.length,manual:ps.some(p=>p.manual),pendingReview:ps.some(p=>p.review==='pending'),lv,plv,ps};
  if(holName(d)&&isWeekday(d))return{...o,st:'hol'};
  if(lv.some(l=>l.unit==='day'&&intervals(l,d).length))return{...o,st:'leave'};
  if(d>t)return{...o,st:'future'};if(!isWork(d))return{...o,st:'off'};
  let es=s,ee=e;iv.forEach(([a,b])=>{if(a<=s)es=Math.max(es,b);if(b>=e)ee=Math.min(ee,a)});
  const fi=ins.length?Math.min(...ins.map(p=>p.min)):null,lo=outs.length?Math.max(...outs.map(p=>p.min)):null;
  const late=fi!==null&&fi>es+g,early=lo!==null&&lo<ee;o.late=late?fi-es:0;o.early=early?ee-lo:0;if(fi!==null&&lo!==null&&lo>fi)o.work=workMin(fi,lo);
  const over=d<t||nowMin()>=ee;
  if(!ins.length&&!outs.length)return{...o,st:vis.length?'field':over?'absent':'notyet'};
  if(ins.length&&outs.length)return{...o,st:late?'late':early?'early':'normal'};
  if(ins.length)return{...o,st:over?'missing':'duty'};
  return{...o,st:'missing'};
}
const SL={normal:['正常','normal'],late:['遲到','late'],early:['早退','early'],missing:['缺卡','missing'],absent:['曠職／未打卡','absent'],leave:['請假','leave'],field:['其他打卡','field'],duty:['上班中','duty'],notyet:['尚未打卡','off'],off:['非出勤日','off'],future:['','off'],hol:['國定假日','leave']};
const tag=s=>SL[s][0]?`<span class="tag t-${SL[s][1]}">${SL[s][0]}</span>`:'';

/* ================= 定位 ================= */
const hav=(a,b,c,d)=>{const R=6371000,r=x=>x*Math.PI/180,dl=r(c-a),dn=r(d-b),x=Math.sin(dl/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(x))};
const sitesFor=pid=>S.sites.filter(s=>s.active!==false&&s.lat!=null&&(s.pid===null||s.pid===pid));
function nearest(pid,lat,lng){let b=null;sitesFor(pid).forEach(s=>{const d=Math.round(hav(lat,lng,s.lat,s.lng));const r=s.radius||SET.defaultRadius;if(!b||(d-r)<(b.d-b.r))b={d,s,r}});return b}
class GeoErr extends Error{constructor(kind,m){super(m);this.kind=kind}}
function locate(){return new Promise((res,rej)=>{
  if(!window.isSecureContext)return rej(new GeoErr('insecure','這個網址不是 https，手機不允許定位。請用公司提供的 https 網址開啟。'));
  if(!navigator.geolocation)return rej(new GeoErr('unsupported','這個瀏覽器不支援定位，請改用手機的 Safari 或 Chrome。'));
  navigator.geolocation.getCurrentPosition(p=>res({lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy}),
    e=>rej(new GeoErr(e.code===1?'denied':'signal',e.code===1?'你沒有允許這個網站使用定位。':'收不到 GPS 訊號。')),{enableHighAccuracy:true,timeout:20000,maximumAge:0})})}
const GEO_HELP={
  denied:`<b>請打開定位權限後再按「重新定位」：</b><ul class="help"><li><b>iPhone：</b>設定 → 隱私權與安全性 → 定位服務（打開）→ 往下找「Safari 網站」→ 選「使用 App 期間」。<br>如果是從主畫面打開的，也一樣設定 Safari。若還是不行：設定 → Safari → 位置 → 選「詢問」或「允許」。</li><li><b>Android（Chrome）：</b>先把手機的「定位／位置」打開（從上往下滑的快捷鍵）。再到 Chrome 右上角「⋮」→ 設定 → 網站設定 → 位置 → 找到這個網站改成「允許」。或點網址列左邊的圖示 → 權限 → 位置 → 允許。</li></ul>`,
  signal:`請到<b>窗邊或室外</b>，等幾秒後再按「重新定位」。在地下室、電梯或大樓中間常常收不到 GPS。`,
  insecure:'請用公司提供的 https 網址開啟（加入主畫面的那個）。',unsupported:'請改用手機的 Safari（iPhone）或 Chrome（Android）。'};
async function nom(url){const c=new AbortController();setTimeout(()=>c.abort(),5000);const r=await fetch(url,{signal:c.signal});return r.json()}
const revGeo=async p=>{try{return(await nom(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${p.lat}&lon=${p.lng}&accept-language=zh-TW`)).display_name||''}catch(e){return''}};
const mapUrl=(lat,lng)=>`https://www.google.com/maps?q=${lat},${lng}`;

/* ================= 資料層（Supabase） ================= */
const toP=r=>({id:r.id,pid:r.person_id,date:r.date,min:r.min,ts:Date.parse(r.ts),type:r.type,lat:r.lat,lng:r.lng,acc:r.accuracy_m,dist:r.distance_m,siteName:r.site_name,inRange:r.in_range,address:r.address,manual:r.manual,remote:r.remote,place:r.place,purpose:r.purpose,note:r.note,review:r.review,reviewNote:r.review_note,corrected:r.corrected,demo:r.demo});
const fromP=p=>({person_id:p.pid,ts:new Date(p.ts).toISOString(),date:p.date,min:p.min,type:p.type,lat:p.lat??null,lng:p.lng??null,accuracy_m:p.acc??null,distance_m:p.dist??null,site_name:p.siteName??null,in_range:p.inRange??null,address:p.address??null,manual:!!p.manual,remote:!!p.remote,place:p.place??null,purpose:p.purpose??null,note:p.note??null,review:p.review||'none',corrected:!!p.corrected,demo:!!p.demo,device:p.device??null});
const toL=r=>({id:r.id,no:r.no,pid:r.person_id,type:r.type,unit:r.unit,start:r.start_date,end:r.end_date,hours:+r.hours,reported:r.reported,status:r.status,decided:r.decided_at,reason2:r.reject_reason});
const toPe=r=>({id:r.id,userId:r.user_id,email:r.email,name:r.name,kind:r.kind,role:r.role,hire:r.hire,active:r.active,consent:r.consent_at});
const toS=r=>({id:r.id,pid:r.person_id,name:r.name,addr:r.addr,lat:r.lat,lng:r.lng,radius:r.radius_m,active:r.active});
let sb=null;
const chk=({data,error})=>{if(error)throw error;return data};
const API={
  async session(){return (await sb.auth.getSession()).data.session},
  async loadAll(){
    SET={...SET_DEF,...(chk(await sb.from('settings').select('data').eq('id',1).maybeSingle())?.data||{})};
    const me=chk(await sb.from('people').select('*').eq('user_id',(await API.session()).user.id).maybeSingle());
    S.me=me?toPe(me):null;if(!S.me)return;
    S.people=isAdmin()?chk(await sb.from('people').select('*').order('created_at')).map(toPe):[S.me];
    S.sites=chk(await sb.from('sites').select('*').order('created_at')).map(toS);
    S.leaves=chk(await sb.from('leaves').select('*').order('start_date')).map(toL);
    S.punches=[];S.months=new Set();
    const[y,m]=pd(today());for(let k=0;k<3;k++){const d=addM(`${y}-${P2(m)}-01`,-k);await API.ensureMonth(...pd(d))}
    if(isAdmin()){S.kv={};chk(await sb.from('admin_kv').select('key,value')).forEach(r=>S.kv[r.key]=r.value);S.invite=chk(await sb.from('settings_private').select('invite_code').eq('id',1).maybeSingle())?.invite_code||''}
  },
  async ensureMonth(y,m){const k=ymOf(y,m);if(S.months.has(k))return;const[f,t]=mRange(y,m);
    const rows=chk(await sb.from('punches').select('*').gte('date',f).lte('date',t).order('ts'));S.punches=S.punches.filter(p=>!p.date.startsWith(k)).concat(rows.map(toP));S.months.add(k)},
  async addPunch(p){const r=chk(await sb.from('punches').insert(fromP(p)).select('*').single());S.punches.push(toP(r));return r},
  async updPunch(id,patch){chk(await sb.from('punches').update(patch).eq('id',id));},
  async delPunch(id){chk(await sb.from('punches').delete().eq('id',id));S.punches=S.punches.filter(p=>p.id!==id)},
  async addLeave(l){const r=chk(await sb.from('leaves').insert({no:l.no,person_id:l.pid,type:'leave',unit:l.unit,start_date:l.start,end_date:l.end,hours:l.hours,reported:true,status:'pending'}).select('*').single());S.leaves.push(toL(r))},
  async updLeave(id,patch){chk(await sb.from('leaves').update(patch).eq('id',id))},
  async delLeave(id){chk(await sb.from('leaves').delete().eq('id',id));S.leaves=S.leaves.filter(l=>l.id!==id)},
  async savePerson(p){const row={name:p.name,kind:p.kind||'正職',role:p.role||'employee',hire:p.hire||null,active:p.active!==false};
    if(p.id){chk(await sb.from('people').update(row).eq('id',p.id))}else{const r=chk(await sb.from('people').insert(row).select('*').single());S.people.push(toPe(r));return r}},
  async delPerson(id){chk(await sb.from('people').delete().eq('id',id));S.people=S.people.filter(p=>p.id!==id)},
  async saveSite(s){const row={person_id:s.pid,name:s.name,addr:s.addr||null,lat:s.lat??null,lng:s.lng??null,radius_m:+s.radius||SET.defaultRadius,active:s.active!==false};
    if(s.id)chk(await sb.from('sites').update(row).eq('id',s.id));else{const r=chk(await sb.from('sites').insert(row).select('*').single());S.sites.push(toS(r))}},
  async delSite(id){chk(await sb.from('sites').delete().eq('id',id));S.sites=S.sites.filter(s=>s.id!==id)},
  async saveSet(){chk(await sb.from('settings').update({data:SET}).eq('id',1))},
  async setInvite(c){chk(await sb.from('settings_private').update({invite_code:c||null}).eq('id',1));S.invite=c},
  async kvSet(k,v){S.kv[k]=v;chk(await sb.from('admin_kv').upsert({key:k,value:v,updated_at:new Date().toISOString()}))},
  async consent(){chk(await sb.rpc('give_consent'));S.me.consent=new Date().toISOString()},
};
let saveTimers={};
const kvSoon=(k,v)=>{S.kv[k]=v;clearTimeout(saveTimers[k]);saveTimers[k]=setTimeout(()=>API.kvSet(k,v).catch(err),600)};
function err(e){console.error(e);const m=String(e&&(e.message||e.error_description)||e);
  UI.msg=['err',/punches_one_in_out|duplicate key/.test(m)?'今天已經打過這個卡了':/row-level security|permission/.test(m)?'沒有權限做這件事':/Failed to fetch|NetworkError|network/i.test(m)?'網路不穩，請稍後再試':'發生錯誤：'+m];render()}
async function run(fn,okMsg){try{UI.busy=true;await fn();if(okMsg)UI.msg=['good',okMsg]}catch(e){return err(e)}finally{UI.busy=false}render()}

/* ================= 薪資 ================= */
const PAYDEF={mode:'monthly',base:0,hourly:0,li:0,hi:0,dayRate:0,unit:''};
const payOf=p=>Object.assign({},PAYDEF,S.kv['pay:'+p.id]||{});
const ADJDEF={bonus:0,course:0,car:0,adv:0,typhoon:0,shop:0,note:'',pDays:0,hours:0};
const adjOf=(ym,pid)=>Object.assign({},ADJDEF,S.kv[`adj:${ym}:${pid}`]||{});
const payRecOf=(ym,pid)=>Object.assign({status:'unpaid',date:'',method:'轉帳',note:'',amount:null},S.kv[`payment:${ym}:${pid}`]||{});
const tracked=p=>!!p.userId;
function payCalc(pid,y,m){
  const p=person(pid),pay=payOf(p),ym=ymOf(y,m),a=adjOf(ym,pid),[from,to]=mRange(y,m),days=eachD(from,to);
  const notes=[];let lvDays=0,absentD=[],missD=[];
  if(tracked(p)){
    S.leaves.filter(l=>l.pid===pid&&l.status==='approved').forEach(l=>days.forEach(d=>{const n=leaveDaysOn(l,d);if(n){lvDays+=n;notes.push(`*${md(d)} 請假${l.unit==='day'?'整天':l.unit==='half_am'?'上半日':'下半日'}`)}}));
    const ev=days.filter(isWork).map(d=>[d,evalDay(d,pid)]);absentD=ev.filter(([,e])=>e.st==='absent').map(([d])=>d);missD=ev.filter(([,e])=>e.st==='missing').map(([d])=>d);
  }else{lvDays=+a.pDays;if(lvDays)notes.push(`*請假 ${lvDays} 天`)}
  const hourly=pay.mode==='hourly',dayRate=hourly?0:(+pay.dayRate||Math.round(+pay.base/30));
  const it={base:Math.round(hourly?+pay.hourly*+a.hours:+pay.base),bonus:+a.bonus,course:+a.course,car:+a.car,adv:+a.adv,li:+pay.li,hi:+pay.hi,typhoon:+a.typhoon,leave:Math.round(dayRate*lvDays),shop:+a.shop};
  const gross=it.base+it.bonus+it.course+it.car+it.adv,dedTotal=it.li+it.hi+it.typhoon+it.leave+it.shop;
  if(it.leave)notes.push(`*${m}月請假 扣 $${money(dayRate)}/天`);
  if(hourly)notes.push(`*時薪 $${money(pay.hourly)} × ${+a.hours} 小時`);
  if(a.note)a.note.split('\n').filter(Boolean).forEach(t=>notes.push('*'+t));
  return{it,gross,dedTotal,net:gross-dedTotal,notes,dayRate,lvDays,absentD,missD,blocked:absentD.length+missD.length>0,tracked:tracked(p)};
}
function drawSlip(pid,y,m){
  const W=1240,H=1754,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d'),F='"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
  const p=person(pid),pay=payOf(p),r=payCalc(pid,y,m),$m=n=>'$'+money(n);
  const T=(t,X,Y,o={})=>{x.font=`${o.b===false?'':'700 '}${o.sz||24}px ${F}`;x.fillStyle=o.c||'#000';x.textAlign=o.a||'left';x.textBaseline='middle';x.fillText(t,X,Y);return x.measureText(t).width};
  x.fillStyle='#fff';x.fillRect(0,0,W,H);
  const U=(t,Y)=>{const w=T(t,W/2,Y,{sz:30,a:'center'});x.fillRect(W/2-w/2,Y+20,w,2)};
  U(SET.company||'皇藝文創有限公司',138);U('員工薪資明細表',188);
  const C=[146,247,348,449,549,650,1099],R0=212,RH=50,line=(a,b,c2,d,w=1.5)=>{x.lineWidth=w;x.strokeStyle='#000';x.beginPath();x.moveTo(a,b);x.lineTo(c2,d);x.stroke()};
  const cx=(i,j)=>(C[i]+C[j])/2,cy=k=>R0+RH*k+RH/2;
  // 表頭列：單位／姓名／月份
  x.lineWidth=3;x.strokeRect(C[0],R0,C[6]-C[0],RH);
  [1,2,3,4,5].forEach(i=>line(C[i],R0,C[i],R0+RH));
  T('單位',cx(0,1),cy(0),{a:'center'});T(pay.unit||'',cx(1,2),cy(0),{a:'center',b:false});T('姓名',cx(2,3),cy(0),{a:'center'});
  T(p.name,cx(3,4),cy(0),{a:'center',b:false,sz:26});T('月份',cx(4,5),cy(0),{a:'center'});T(`${y-1911} 年  ${m} 月`,cx(5,6),cy(0),{a:'center'});
  // 明細
  const top=R0+RH+4,rows=[['本薪',r.it.base,'勞保',r.it.li],['獎金',r.it.bonus,'健保',r.it.hi],['課程費',r.it.course,'颱風假',r.it.typhoon],['車資',r.it.car,'請假',r.it.leave],['代墊費',r.it.adv,'員購',r.it.shop]];
  const ry=k=>top+RH*k,mid=k=>ry(k)+RH/2;
  rows.forEach((rw,k)=>{T(rw[0],cx(0,1),mid(k),{a:'center'});T($m(rw[1]),C[2]-10,mid(k),{a:'right'});T(rw[2],C[2]+12,mid(k));T(rw[3]||k!==4?$m(rw[3]):'',C[4]-10,mid(k),{a:'right'});line(C[0],ry(k+1),C[4],ry(k+1))});
  T('應領',cx(0,1),mid(5),{a:'center'});T($m(r.gross),C[2]-10,mid(5),{a:'right'});T('應扣',C[2]+12,mid(5));T($m(r.dedTotal),C[4]-10,mid(5),{a:'right'});
  line(C[0],ry(6),C[4],ry(6));T('實領',cx(0,1),mid(6),{a:'center'});T($m(r.net),C[4]-10,mid(6),{a:'right',c:'#e00000'});
  [1,2,3].forEach(i=>line(C[i],top,C[i],ry(i===1?7:6)));line(C[1],ry(6),C[1],ry(7));
  line(C[0],ry(5),C[4],ry(5),3);
  x.lineWidth=3;x.strokeRect(C[0],top,C[4]-C[0],RH*7);x.strokeRect(C[4],top,C[6]-C[4],RH*7);
  // 備註
  T('◎備註 :',C[4]+8,mid(0));
  let k=1;const maxW=C[6]-C[4]-20;
  r.notes.forEach(t=>{let s='';[...t].forEach(ch=>{x.font=`700 22px ${F}`;if(x.measureText(s+ch).width>maxW){if(k<7)T(s,C[4]+8,mid(k),{sz:22});k++;s=ch}else s+=ch});if(k<7)T(s,C[4]+8,mid(k),{sz:22});k++});
  if(k>7)T('（備註過多，部分省略）',C[6]-8,mid(6),{sz:18,a:'right',b:false,c:'#666'});
  T('*代墊費 /車馬購票證明',C[0]+8,ry(7)+90,{sz:22});
  return c;
}
const loadLib=(g,src)=>new Promise((res,rej)=>{if(window[g])return res(window[g]);const s=document.createElement('script');s.src=src;s.onload=()=>res(window[g]);s.onerror=()=>rej(new Error('元件載入失敗，請確認網路'));document.head.appendChild(s)});
async function slipPdf(pid,y,m){const{jsPDF}=await loadLib('jspdf','https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'),doc=new jsPDF({unit:'mm',format:'a4'});doc.addImage(drawSlip(pid,y,m).toDataURL('image/jpeg',0.92),'JPEG',0,0,210,297);return doc.output('blob')}
function saveBlob(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return true}
const csv=rows=>'﻿'+rows.map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
const saveCsv=(n,rows)=>saveBlob(n,new Blob([csv(rows)],{type:'text/csv'}));

/* ================= 日曆選單 ================= */
function dpBtn(key,val,o={}){return`<button type="button" class="line dpb" data-dp="${key}" data-v="${val||''}" data-min="${o.min||''}" data-max="${o.max||''}" style="width:100%;text-align:left">📅 ${val?val+'（週'+WD[wd(val)]+'）':'點我選日期'}</button>`}
function viewCal(){
  const{y,m,v,min,max}=UI.cal,lead=wd(y+'-'+P2(m)+'-01'),n=dim(y,m),Y=pd(today())[0],ys=[];for(let i=Y+2;i>=1980;i--)ys.push(i);
  let g='';for(let i=0;i<lead;i++)g+='<div></div>';
  for(let i=1;i<=n;i++){const d=y+'-'+P2(m)+'-'+P2(i),dis=(min&&d<min)||(max&&d>max),h=holName(d),we=!isWeekday(d);
    g+=`<button type="button" data-cd="${d}" ${dis?'disabled':''} title="${esc(h||'')}" style="padding:8px 0;border-radius:8px;${d===v?'':'background:#fff;color:'+(h?'var(--bad)':we?'#aaa':'var(--ink)')+';border:1px solid var(--line)'}">${i}${h?'<div style="font-size:9px;line-height:1">假</div>':''}</button>`}
  return`<div class="sheet" id="calbg"><div><div class="row" style="justify-content:space-between"><button type="button" class="line sm" id="cprev">‹</button><select id="cy" style="width:auto">${ys.map(i=>`<option ${i===y?'selected':''}>${i}</option>`).join('')}</select><select id="cmo" style="width:auto">${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${i+1===m?'selected':''}>${i+1} 月</option>`).join('')}</select><button type="button" class="line sm" id="cnext">›</button></div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px">${[...WD].map(w=>`<div class="mute small" style="text-align:center">${w}</div>`).join('')}${g}</div><div class="row" style="margin-top:12px"><button type="button" class="line sm" id="ctoday">今天</button><button type="button" class="line sm" id="cclose">取消</button></div></div></div>`;
}
let LF={unit:'day',start:today(),ok:false},HF={date:'',name:''},CF={pid:'',date:today(),type:'in',h:'10',m:'00',reason:''};
function dpSet(k,v){
  if(k==='ls')LF.start=v;else if(k==='hol')HF.date=v;else if(k==='cd')CF.date=v;
  else if(k.startsWith('hire:')){const p=person(k.slice(5));p.hire=v;API.savePerson(p).catch(err)}
  else if(k.startsWith('pay:')){const[,ym,pid]=k.split(':');const r=payRecOf(ym,pid);r.date=v;kvSoon(`payment:${ym}:${pid}`,r)}
}
const ymSel=(idY,idM,y,m)=>{const Y=pd(today())[0],ys=[];for(let i=Y+1;i>Y-5;i--)ys.push(i);return`<select id="${idY}" style="width:110px">${ys.map(i=>`<option ${i===y?'selected':''} value="${i}">${i} 年</option>`).join('')}</select><select id="${idM}" style="width:90px">${Array.from({length:12},(_,i)=>`<option ${i+1===m?'selected':''} value="${i+1}">${i+1} 月</option>`).join('')}</select>`};

/* ================= 登入 ================= */
function viewAuth(){
  const m=UI.authMode;
  if(m==='reset')return`<div class="auth"><h1>設定新密碼</h1>${M()}<div class="card"><label>新密碼（至少 8 碼）</label><input type="password" id="np1" data-keep="np1" value="${fv('np1')}"><label>再輸入一次</label><input type="password" id="np2" data-keep="np2" value="${fv('np2')}"><button style="width:100%;margin-top:12px" id="npok">儲存</button></div></div>`;
  return`<div class="auth"><h1>國王才藝｜出勤打卡</h1>${M()}<div class="card"><div class="seg"><button data-am="login" class="${m==='login'?'on':''}">登入</button><button data-am="signup" class="${m==='signup'?'on':''}">第一次使用（註冊）</button></div>
  ${m==='signup'?`<label>姓名（請填和公司登記一樣的全名）</label><input id="au_name" data-keep="au_name" value="${fv('au_name')}" autocomplete="name">`:''}
  <label>Email</label><input type="email" id="au_email" data-keep="au_email" value="${fv('au_email')}" autocomplete="username"><label>密碼${m==='signup'?'（至少 8 碼）':''}</label><input type="password" id="au_pw" data-keep="au_pw" value="${fv('au_pw')}" autocomplete="${m==='signup'?'new-password':'current-password'}">
  ${m==='signup'?`<label>公司邀請碼（向管理員索取）</label><input id="au_inv" data-keep="au_inv" value="${fv('au_inv')}">`:''}
  <button style="width:100%;margin-top:14px" id="auok" ${UI.busy?'disabled':''}>${m==='signup'?'註冊':'登入'}</button>
  ${m==='login'?`<p class="small"><a href="#" id="forgot">忘記密碼？</a></p>`:''}</div>
  <p class="mute small">打開後可以按瀏覽器的「分享 → 加入主畫面」（iPhone）或「⋮ → 加到主畫面」（Android），之後像 App 一樣開啟。</p></div>`;
}
async function doAuth({email,pw,name,invite}){
  if(!email||!pw)return err('請輸入 Email 和密碼');
  if(UI.authMode==='signup'){
    if(!name)return err('請填姓名');if(pw.length<8)return err('密碼至少 8 碼');
    const{data,error}=await sb.auth.signUp({email,password:pw,options:{data:{name,invite},emailRedirectTo:location.origin+location.pathname}});
    if(error)return err(/Database error|BAD_INVITE|REGISTRATION_CLOSED/.test(error.message)?'邀請碼不正確，或管理員還沒開放註冊':error.message);
    if(!data.session){UI.f={au_email:email};UI.msg=['good','註冊成功！請到信箱點確認信，再回來登入。'];UI.authMode='login';return render()}
  }else{const{error}=await sb.auth.signInWithPassword({email,password:pw});if(error)return err('Email 或密碼不正確')}
  UI.f={};await boot();
}

/* ================= 畫面框架 ================= */
const TABS={emp:[['punch','打卡'],['rec','我的紀錄'],['leave','請假'],['al','特休']],
  admin:[['board','今日看板'],['ppl','人員與地址'],['shared','共用打卡地點'],['arec','出勤紀錄'],['review','審核'],['stat','特休／請假統計'],['exp','匯出'],['set','設定']],
  acc:[['staff','員工資料'],['slip','薪資單'],['paid','支付紀錄'],['pay','薪資設定']]};
const M=()=>UI.msg?`<div class="msg ${UI.msg[0]}">${esc(UI.msg[1])}</div>`:'';
const pendingCount=()=>S.leaves.filter(l=>l.status==='pending').length+S.punches.filter(p=>p.review==='pending').length;
function render(){
  const app=$('app');if(!app)return;
  if(!sb){$('seg').innerHTML='';$('nav').innerHTML='';app.innerHTML=`<div class="auth"><h1>尚未設定資料庫</h1><div class="card">請在 config.js 填入 Supabase 的網址與 anon key（見 README）。</div></div>`;return}
  if(!S.me||UI.authMode==='reset'){$('seg').innerHTML='';$('nav').innerHTML='';$('who').textContent='';app.innerHTML=S.session&&!S.me&&UI.authMode!=='reset'?`<div class="auth"><h1>找不到你的人員資料</h1><div class="card">帳號已登入，但還沒連結到人員。請聯絡管理員。<button class="line sm" id="logout" style="margin-top:10px">登出</button></div></div>`:viewAuth();return bind()}
  const roles=isAdmin()?[['emp','我的打卡'],['admin','管理員'],['acc','會計']]:[];if(!isAdmin())UI.role='emp';
  $('seg').innerHTML=roles.map(([k,v])=>`<button data-role="${k}" class="${UI.role===k?'on':''}">${v}</button>`).join('');
  $('who').innerHTML=`${esc(S.me.name)} <button class="line sm" id="logout" style="padding:2px 8px">登出</button>`;
  const list=TABS[UI.role];if(!list.some(t=>t[0]===UI.tab))UI.tab=list[0][0];const pc=pendingCount();
  const needConsent=UI.role==='emp'&&!S.me.consent;
  $('nav').innerHTML=needConsent?'':list.map(([k,v])=>`<button class="${UI.tab===k?'on':''}" data-t="${k}">${v}${k==='review'&&pc?`<span class="badge">${pc}</span>`:''}</button>`).join('');
  const V={punch:viewPunch,rec:()=>viewRec(S.me.id),leave:viewLeave,al:()=>viewAl(S.me.id),board:viewBoard,ppl:viewPpl,shared:viewShared,arec:viewARec,review:viewReview,stat:viewStat,exp:viewExp,set:viewSet,staff:viewStaff,slip:viewSlip,paid:viewPaid,pay:viewPaySet};
  app.innerHTML=(needConsent?viewConsent():V[UI.tab]())+(UI.pend?viewPend():'')+(UI.cal?viewCal():'');bind();
}
function viewConsent(){return`<h1>打卡與定位說明</h1><div class="card"><ul><li><b>記錄什麼：</b>只在你按下「上班／下班打卡」的那一瞬間，記錄時間、當下位置、與打卡地點的距離和定位精準度。</li><li><b>不會記錄：</b>不即時追蹤、不記錄移動軌跡、下班後不取位。</li><li><b>誰看得到：</b>你自己和公司管理員。其他同事看不到。</li></ul><p class="mute">不同意則無法打卡。</p><button id="agree">我了解並同意</button></div>`}

/* ================= 員工：打卡 ================= */
function viewPunch(){
  const pid=S.me.id,d=today(),ps=validPunches(pid,d).sort((a,b)=>a.ts-b.ts),hasIn=ps.some(x=>x.type==='in'),hasOut=ps.some(x=>x.type==='out'),sites=sitesFor(pid);
  let h=`<h1>${esc(S.me.name)}，你好</h1><div class="mute">${d}（週${WD[wd(d)]}）· 上班 ${SET.start}・下班 ${SET.end}${holName(d)?`　<span class="tag t-leave">${esc(holName(d))} 放假</span>`:''}</div>`;
  h+=sites.length?`<div class="mute small">可打卡地點：${sites.map(s=>`${esc(s.name)}（${s.radius} 公尺內）`).join('、')}</div>`:`<div class="msg note small">管理員還沒有設定你的打卡地點；上下班打卡時請用「我在外面工作」。</div>`;
  if(hasIn&&!hasOut)h+=`<div class="banner">⏰ 你今天已打上班卡，還沒打下班卡${nowMin()>=shift().e?'（已過下班時間）':''}。下班前記得打卡。</div>`;
  h+=M()+`<div style="margin-top:12px"><button class="big in" id="bin" ${hasIn?'disabled':''}>上班打卡<small>${hasIn?'今天已打上班卡':'按下後取得目前位置'}</small></button><button class="big out" id="bout" ${hasOut?'disabled':''}>下班打卡<small>${hasOut?'今天已打下班卡':'按下後取得目前位置'}</small></button><button class="big" id="bvis">其他打卡<small>到機構拜訪 / 外面辦公使用（填寫所在位置）</small></button></div>`;
  h+=`<div class="card"><h2>今天的打卡</h2>${ps.length?`<table>${ps.map(punchRow).join('')}</table>`:'<div class="mute">還沒有打卡紀錄</div>'}</div>`;
  return h;
}
const TN={in:'上班',out:'下班',visit:'其他打卡'};
const reviewTag=p=>p.review==='pending'?'<span class="tag t-pending">手動・待審核</span>':p.review==='ok'?'<span class="tag t-approved">手動・已核可</span>':p.review==='rejected'?'<span class="tag t-rejected">已退回</span>':'';
const punchRow=p=>`<tr class="${p.remote||p.manual?'fr':''}"><td>${hm(p.min)}</td><td><b>${TN[p.type]}</b> ${p.inRange===true?'<span class="tag t-normal">範圍內</span>':''}${reviewTag(p)}${p.corrected?'<span class="tag t-off">補登</span>':''}${p.demo?'<span class="tag t-off">示範</span>':''}<div class="mute small">${p.place?esc((p.purpose?p.purpose+'：':'')+p.place)+' · ':''}${p.dist!=null&&p.siteName?`距「${esc(p.siteName)}」${p.dist} 公尺 · `:''}${p.acc!=null?`精準度 ±${p.acc} 公尺 · `:''}${esc(p.address||'')}${p.lat!=null?` <a href="${mapUrl(p.lat,p.lng)}" target="_blank" rel="noopener">地圖</a>`:''}${p.reviewNote?` · 管理員：${esc(p.reviewNote)}`:''}</div></td></tr>`;
async function startPunch(type){
  UI.msg=null;
  if(type==='visit'){UI.pend={type,f:{purpose:'到機構拜訪'}};return render()}
  UI.pend={type,loading:true,f:{rwt:'咖啡廳'}};render();
  try{const p=await locate();const near=nearest(S.me.id,p.lat,p.lng);UI.pend={...UI.pend,loading:false,...p,near,inside:!!near&&near.d<=near.r,address:''};render();UI.pend&&(UI.pend.address=await revGeo(p));if(UI.pend)render()}
  catch(e){UI.pend={...UI.pend,loading:false,error:e.kind||'signal',errMsg:e.message};render()}
}
function viewPend(){
  const P=UI.pend,t=P.type,f=P.f,T=({in:'上班打卡',out:'下班打卡',visit:'其他打卡'})[t];
  let h=`<div class="sheet"><div><h2>${T}</h2>`;
  if(t==='visit'){
    h+=`<div class="mute small">不用定位，寫下你現在在哪裡就好。這筆會標示「手動」，由管理員審核。</div><label>用途</label><select data-pf="purpose">${['到機構拜訪','外面辦公'].map(o=>`<option ${f.purpose===o?'selected':''}>${o}</option>`).join('')}</select><label>你現在所在的位置 *</label><input data-pf="place" value="${esc(f.place||'')}" placeholder="例如：小太陽美語補習班、星巴克竹北店"><label>備註（選填）</label><input data-pf="note" value="${esc(f.note||'')}">`;
  }else if(P.loading)h+='<div>定位中…請稍候（約 5～20 秒）</div>';
  else if(P.error)h+=`<div class="msg err"><b>${esc(P.errMsg)}</b></div><div class="small">${GEO_HELP[P.error]||''}</div><div class="row" style="margin-top:10px"><button class="sm" id="retry">重新定位</button>${isAdmin()?'<button class="line sm" id="demo">示範打卡（管理員測試用）</button>':''}</div>`;
  else{
    if(!P.demo)h+=`<div class="card" style="background:#fcf9f8;margin:0 0 10px"><b>${esc(P.address||`座標 ${P.lat.toFixed(5)}, ${P.lng.toFixed(5)}`)}</b><div class="mute small">定位精準度約 ±${Math.round(P.acc)} 公尺 · <a href="${mapUrl(P.lat,P.lng)}" target="_blank" rel="noopener">在地圖確認</a></div>${P.acc>100?'<div class="msg note small">精準度偏差較大，建議到窗邊或室外按「重新定位」。</div>':''}</div>`;
    else h+='<div class="msg note">示範打卡（管理員測試用，會標示「示範」）。</div>';
    if(!P.demo&&!P.inside){
      h+=`<div class="msg err"><b>超出打卡範圍</b><br>${P.near?`你目前距離打卡地點「${esc(P.near.s.name)}」約 <b>${money(P.near.d)} 公尺</b>（需在 ${P.near.r} 公尺內）。`:'管理員還沒有幫你設定打卡地點。'}</div>`;
      if(P.remoteMode)h+=`<label>你在哪裡工作？*</label><select data-pf="rwt">${['咖啡廳','客戶／學校','家裡','共享空間','其他'].map(o=>`<option ${f.rwt===o?'selected':''}>${o}</option>`).join('')}</select><label>地點名稱 *</label><input data-pf="rwn" value="${esc(f.rwn||'')}" placeholder="例如：星巴克新竹中正店">`;
      else h+=`<p class="mute small">如果位置不準，可以按「重新定位」再試一次。如果你今天在外面工作，請按「我在外面工作」寫下地點（會標示手動、由管理員審核）。</p><button class="line sm" id="retry">重新定位</button>`;
    }else if(!P.demo)h+=`<div class="msg good">✓ 在打卡範圍內（距「${esc(P.near.s.name)}」約 ${P.near.d} 公尺）</div>`;
  }
  h+=`<div id="perr" class="msg err hide"></div><div class="row" style="margin-top:12px">`;
  if(t==='visit'||P.demo||P.inside||P.remoteMode)h+=`<button id="ok" style="flex:1" ${UI.busy?'disabled':''}>${P.remoteMode?'確認，以外面工作打卡':'確認打卡'}</button>`;
  else if(!P.loading&&!P.error)h+=`<button id="rw" style="flex:1">我在外面工作</button>`;
  return h+`<button class="line" id="cancel">取消</button></div><p class="mute small">只記錄這一刻的位置，不會持續追蹤。</p></div></div>`;
}
async function confirmPunch(){
  const P=UI.pend,f=P.f,perr=t=>{const e=$('perr');e.textContent=t;e.classList.remove('hide')};
  const x=tp(Date.now());const base={pid:S.me.id,date:x.date,min:x.min,ts:Date.now(),type:P.type,device:navigator.userAgent.slice(0,200)};
  let rec;
  if(P.type==='visit'){if(!(f.place||'').trim())return perr('請填寫你現在所在的位置');rec={...base,manual:true,review:'pending',place:f.place.trim(),purpose:f.purpose,note:f.note||null}}
  else{
    if(validPunches(S.me.id,x.date).some(p=>p.type===P.type)){UI.pend=null;return err(P.type==='in'?'今天已經打過上班卡了':'今天已經打過下班卡了')}
    rec={...base,lat:P.lat??null,lng:P.lng??null,acc:P.acc!=null?Math.round(P.acc):null,dist:P.near?P.near.d:null,siteName:P.near?P.near.s.name:null,address:P.address||null,demo:!!P.demo};
    if(P.demo){if(!isAdmin())return;rec.inRange=null}
    else if(P.remoteMode){if(!(f.rwn||'').trim())return perr('請寫下你在哪裡工作');rec={...rec,inRange:false,remote:true,manual:true,review:'pending',place:f.rwn.trim(),purpose:f.rwt}}
    else if(P.inside)rec.inRange=true;else return;
  }
  const label=({in:'上班',out:'下班',visit:'其他'})[P.type];
  if(P.demo){UI.pend=null;return run(async()=>{const{data,error}=await sb.from('punches').insert(fromP(rec)).select('*').single();if(error)throw error;S.punches.push(toP(data))},`${label}打卡（示範）成功`)}
  UI.pend=null;await run(()=>API.addPunch(rec),`${label}打卡成功 ${hm(x.min)}${rec.manual?'（手動，待管理員審核）':''}`);
}

/* ================= 員工：紀錄 ================= */
let REC=(()=>{const[y,m]=pd(today());return{y,m}})();
function recTable(pid,y,m){
  const[from,to]=mRange(y,m),days=eachD(from,to).filter(isWeekday),c={};const ev=days.map(d=>[d,evalDay(d,pid)]);ev.forEach(([,e])=>c[e.st]=(c[e.st]||0)+1);
  let h=`<div class="kpi" style="margin:12px 0">${[['normal','正常'],['late','遲到'],['early','早退'],['missing','缺卡'],['absent','曠職'],['leave','請假'],['hol','國定假日']].map(([k,v])=>`<div><b>${c[k]||0}</b><span>${v}</span></div>`).join('')}</div>`;
  return h+`<div class="card scroll"><table><thead><tr><th>日期</th><th>上班</th><th>下班</th><th>狀態</th><th>其他打卡／外面工作</th></tr></thead><tbody>${ev.map(([d,e])=>{
    const dl=`${md(d)}（${WD[wd(d)]}）`;
    if(e.st==='hol')return`<tr style="background:#eef3fa"><td>${dl}</td><td colspan="4"><b style="color:var(--info)">${esc(holName(d))} 放假一天</b></td></tr>`;
    const lv=e.lv.map(l=>`<div class="small"><span class="tag t-approved">已核准</span> 請假・${UN[l.unit]}</div>`).join('')+e.plv.map(l=>`<div class="small"><span class="tag t-pending">申請中</span> 請假・${UN[l.unit]}</div>`).join('');
    if(d>today())return`<tr><td>${dl}</td><td class="mute">—</td><td class="mute">—</td><td>${lv||'<span class="mute small">尚未到</span>'}</td><td></td></tr>`;
    const a=e.ps.find(p=>p.type==='in'),b=e.ps.find(p=>p.type==='out'),cell=p=>p?`<a href="#" data-pdet="${p.id}">${hm(p.min)}</a>${p.manual?' <span class="tag t-pending">手動</span>':''}${p.inRange===true?'':p.lat!=null&&!p.manual?'':''}`:'—';
    return`<tr class="${e.manual?'fr':''}"><td>${dl}</td><td>${cell(a)}</td><td>${cell(b)}</td><td>${tag(e.st)}${e.late?`<div class="mute small">遲到 ${e.late} 分</div>`:''}${e.early?`<div class="mute small">早退 ${e.early} 分</div>`:''}${lv}</td><td class="small">${e.ps.filter(p=>p.manual).map(p=>`<div><a href="#" data-pdet="${p.id}">${hm(p.min)}</a> ${esc((p.purpose||'')+'：'+(p.place||''))} ${reviewTag(p)}</div>`).join('')}</td></tr>`}).join('')}</tbody></table></div><p class="mute small">點時間可以看該筆打卡的位置、距離與精準度。</p>`;
}
function viewRec(pid){return`<h1>我的紀錄</h1>${M()}<div class="row">${ymSel('ry','rm',REC.y,REC.m)}</div>${recTable(pid,REC.y,REC.m)}`+(UI.det?viewDet():'')}
function viewDet(){const p=S.punches.find(x=>x.id===UI.det);if(!p)return'';const d=0.004;
  return`<div class="sheet" id="detbg"><div><h2>${esc(pname(p.pid))}・${TN[p.type]} ${hm(p.min)}</h2><div class="mute small">${p.date}</div><table style="margin-top:8px">${punchRow(p)}</table>
  ${p.lat!=null?`<table class="small"><tr><th>座標</th><td>${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}</td></tr><tr><th>精準度</th><td>±${p.acc??'?'} 公尺</td></tr><tr><th>距離</th><td>${p.siteName?`距「${esc(p.siteName)}」${money(p.dist)} 公尺`:'—'}</td></tr><tr><th>範圍</th><td>${p.inRange===true?'範圍內':p.inRange===false?'範圍外':'—'}</td></tr></table>
  <iframe title="地圖" style="width:100%;height:240px;border:0;border-radius:12px;margin-top:8px" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=${p.lng-d},${p.lat-d},${p.lng+d},${p.lat+d}&layer=mapnik&marker=${p.lat},${p.lng}"></iframe><p><a class="btn btn-line" href="${mapUrl(p.lat,p.lng)}" target="_blank" rel="noopener">用 Google 地圖開啟</a></p>`:'<div class="msg note small">這筆沒有定位資料（手動填寫或補登）。</div>'}
  <button class="line" id="detclose" style="margin-top:8px">關閉</button></div></div>`}

/* ================= 員工：請假、特休 ================= */
function viewLeave(){
  const pid=S.me.id,ok=isWork(LF.start),seg=[['half_am','上半日','10:00~14:00'],['half_pm','下半日','14:00~18:00'],['day','全日','']];
  let h=`<h1>請假</h1>${M()}<div class="card"><label>1. 選日期</label>${dpBtn('ls',LF.start)}<label>2. 選時段</label><div class="row" style="flex-wrap:nowrap">${seg.map(([k,a,b])=>`<button type="button" data-seg="${k}" class="${LF.unit===k?'':'line'}" style="flex:1;padding:14px 6px">${a}${b?`<div class="small" style="opacity:.85">${b}</div>`:''}</button>`).join('')}</div>
  ${ok?'':`<div class="msg err">${holName(LF.start)?`該日是${esc(holName(LF.start))}，放假不用請假`:'該日不是上班日'}</div>`}
  <label style="display:flex;gap:10px;align-items:center;margin-top:16px;color:var(--ink);font-size:16px"><input type="checkbox" id="lck" ${LF.ok?'checked':''} style="width:22px;height:22px">已經跟老闆報備過</label>
  <button style="width:100%;margin-top:14px" id="lok" ${ok&&LF.ok&&!UI.busy?'':'disabled'}>送出請假</button></div>`;
  const mine=S.leaves.filter(l=>l.pid===pid).slice().reverse();
  return h+`<div class="card scroll"><h2>我的請假</h2>${mine.length?`<table>${mine.map(l=>`<tr><td>${l.start}（${WD[wd(l.start)]}）</td><td>${UN[l.unit]}</td><td><span class="tag t-${l.status}">${({pending:'待核准',approved:'已核准',rejected:'已退回',cancelled:'已取消'})[l.status]}</span>${l.reason2?`<div class="mute small">${esc(l.reason2)}</div>`:''}</td><td>${l.status==='pending'?`<button class="line sm" data-lcancel="${l.id}">撤銷</button>`:''}</td></tr>`).join('')}</table>`:'<div class="mute">還沒有請假紀錄</div>'}</div>`;
}
function viewAl(pid){
  const p=person(pid),t=today(),law=`<div class="card"><h2>勞基法第 38 條 特休日數</h2><table><tbody>${[['滿 6 個月～未滿 1 年','3 日'],['滿 1 年～未滿 2 年','7 日'],['滿 2 年～未滿 3 年','10 日'],['滿 3 年～未滿 5 年','每年 14 日'],['滿 5 年～未滿 10 年','每年 15 日'],['滿 10 年以上','每年加 1 日（滿 10 年 16 日），最多 30 日']].map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</tbody></table><div class="legal">依勞基法第 38 條計算，僅供參考，如與法令解釋有出入以勞動部為準。</div></div>`;
  if(!p.hire)return`<h1>特休</h1><div class="msg note">管理員還沒有填你的到職日。</div>`+law;
  const ps=periods(p.hire,t);if(!ps.length)return`<h1>特休</h1><div class="card">到職滿 6 個月起才有特休。你的第一期預計 <b>${periodAt(p.hire,0).start}</b> 開始（3 日）。</div>`+law;
  const c=ps[ps.length-1];
  return`<h1>特休</h1><div class="card"><div class="kpi"><div><b>${c.days} 日</b><span>依法應有（本期）</span></div></div><div class="mute small">週期 ${c.start} ～ ${c.end}（到職日 ${p.hire}，${c.n===0?'滿 6 個月':'滿 '+c.n+' 年'}）</div></div>`+law;
}

/* ================= 管理員 ================= */
const activePeople=()=>S.people.filter(p=>p.active!==false);
const noAddr=p=>!S.sites.some(s=>s.pid===p.id&&s.lat!=null);
function viewBoard(){
  const d=today(),rows=activePeople().filter(tracked).map(p=>({p,e:evalDay(d,p.id)})),pc=pendingCount(),na=activePeople().filter(noAddr);
  const cnt={in:rows.filter(r=>r.e.ps.some(x=>x.type==='in')).length,no:rows.filter(r=>['notyet','absent'].includes(r.e.st)).length,lv:rows.filter(r=>r.e.lv.length).length,mn:rows.filter(r=>r.e.manual).length};
  return`<h1>今日看板 <span class="mute small">${d}（週${WD[wd(d)]}）</span></h1>${M()}${holName(d)?`<div class="msg note">今天是${esc(holName(d))}，放假一天。</div>`:''}
  ${na.length?`<div class="banner" style="background:#fbe4e0;border-color:#f2b8ae;color:var(--bad)">⚠️ ${na.length} 位還沒設定個人打卡地址：${na.map(p=>esc(p.name)).join('、')}　<button class="sm" data-goto="ppl">去設定</button></div>`:''}
  <div class="kpi"><div><b>${cnt.in}</b><span>已打上班卡</span></div><div><b style="color:${cnt.no?'var(--bad)':''}">${cnt.no}</b><span>還沒打卡</span></div><div><b>${cnt.lv}</b><span>請假</span></div><div><b>${cnt.mn}</b><span>手動打卡</span></div><div style="cursor:pointer" data-goto="review"><b style="color:${pc?'var(--bad)':''}">${pc}</b><span>待審核</span></div></div>
  <div class="card scroll" style="margin-top:12px"><table><thead><tr><th>姓名</th><th>狀態</th><th>上班</th><th>下班</th><th>手動／其他打卡</th></tr></thead><tbody>${rows.map(({p,e})=>{const a=e.ps.find(x=>x.type==='in'),b=e.ps.find(x=>x.type==='out'),c=x=>x?`<a href="#" data-pdet="${x.id}">${hm(x.min)}</a>${x.inRange===true?' <span class="tag t-normal">範圍內</span>':''}`:'—';return`<tr class="${e.manual?'fr':''}"><td>${esc(p.name)}</td><td>${tag(e.st)}${e.lv.length?'<div class="mute small">請假</div>':''}</td><td>${c(a)}</td><td>${c(b)}</td><td class="small">${e.ps.filter(x=>x.manual).map(x=>`<a href="#" data-pdet="${x.id}">${hm(x.min)}</a> ${esc((x.purpose||'')+'：'+(x.place||''))} ${reviewTag(x)}`).join('<br>')}</td></tr>`}).join('')||'<tr><td colspan="5" class="mute">還沒有已註冊帳號的員工</td></tr>'}</tbody></table></div>`+(UI.det?viewDet():'');
}
let OPEN='';
function siteEditor(s){return`<div style="border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px"><div class="g2"><div><label>名稱</label><input data-sf="name" data-sid="${s.id}" value="${esc(s.name)}"></div><div><label>打卡範圍</label><select data-sf="radius" data-sid="${s.id}">${[50,100,150,200,300,500,1000,2000].map(v=>`<option value="${v}" ${+s.radius===v?'selected':''}>${v} 公尺</option>`).join('')}</select></div></div><label>地址</label><input data-sf="addr" data-sid="${s.id}" value="${esc(s.addr||'')}" placeholder="完整地址">
  <label>座標（貼上座標或 Google 地圖網址）</label><div class="row" style="flex-wrap:nowrap"><input data-coord="${s.id}" placeholder="例如 24.80123, 120.97123"><button class="sm" data-coordok="${s.id}">套用</button></div>
  <div class="row" style="margin-top:8px"><button class="line sm" data-geo="${s.id}">用地址查座標</button><button class="line sm" data-here="${s.id}">用我現在的位置</button><button class="line sm" data-delsite="${s.id}">刪除</button></div>
  <div class="small" style="margin-top:6px">${s.lat!=null?`<span style="color:var(--ok)">✓ 已定位 ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</span> <a href="${mapUrl(s.lat,s.lng)}" target="_blank" rel="noopener">地圖</a>`:'<span style="color:var(--bad)">⚠️ 尚未定位（沒有座標就無法判斷範圍）</span>'}</div>${(UI.geo&&UI.geo[s.id]||[]).map((r,k)=>`<div class="small" style="margin-top:4px"><button class="line sm" data-pick="${s.id}:${k}">選這個</button> ${esc(r.display_name)}</div>`).join('')}</div>`}
function viewPpl(){
  const na=activePeople().filter(noAddr);
  let h=`<h1>人員與地址</h1>${M()}${na.length?`<div class="banner" style="background:#fbe4e0;border-color:#f2b8ae;color:var(--bad)">⚠️ ${na.length} 位還沒設定個人打卡地址（只能在共用地點打卡，或用「外面工作」）</div>`:''}
  <div class="card"><h2>新增人員</h2><div class="row"><input id="newp" placeholder="姓名（要和員工註冊時填的一樣）" style="flex:1"><button id="newpok">新增</button></div><p class="mute small">員工註冊時填的姓名跟這裡一樣，就會自動連結。邀請碼在「設定」。</p></div>`;
  return h+S.people.map(p=>{const n=S.sites.filter(s=>s.pid===p.id&&s.lat!=null).length,open=OPEN===p.id;
    return`<div class="card ${noAddr(p)&&p.active!==false?'warnrow':''}"><div class="row"><b style="flex:1">${esc(p.name)} <span class="mute small">${p.role==='admin'?'管理員・':''}${p.kind||'正職'}${p.hire?'・到職 '+p.hire:''}・${p.userId?'已註冊 '+esc(p.email||''):'<span style="color:var(--warn)">尚未註冊帳號</span>'}${p.active===false?'・已停用':''}</span>${n?` <span class="tag t-normal">${n} 個打卡地址</span>`:' <span class="tag t-fence">⚠️ 未設定地址</span>'}</b><button class="line sm" data-open="${p.id}">${open?'收合':'編輯'}</button></div>
    ${open?`<div class="g2"><div><label>姓名</label><input data-pe="name" data-pid="${p.id}" value="${esc(p.name)}"></div><div><label>類型</label><select data-pe="kind" data-pid="${p.id}">${['正職','兼職'].map(k=>`<option ${(p.kind||'正職')===k?'selected':''}>${k}</option>`).join('')}</select></div><div><label>權限</label><select data-pe="role" data-pid="${p.id}" ${p.id===S.me.id?'disabled':''}><option value="employee" ${p.role!=='admin'?'selected':''}>員工</option><option value="admin" ${p.role==='admin'?'selected':''}>管理員</option></select></div><div><label>狀態</label><select data-pe="active" data-pid="${p.id}" ${p.id===S.me.id?'disabled':''}><option value="1" ${p.active!==false?'selected':''}>在職</option><option value="0" ${p.active===false?'selected':''}>停用（離職）</option></select></div></div><label>到職日</label>${dpBtn('hire:'+p.id,p.hire,{max:today()})}
    <h3>個人打卡地址</h3>${S.sites.filter(s=>s.pid===p.id).map(siteEditor).join('')}<button class="line sm" data-addsite="${p.id}">＋ 新增一個打卡地址</button>${p.id!==S.me.id?`<div style="margin-top:14px"><button class="line sm" data-delp="${p.id}">刪除此人</button></div>`:''}`:''}</div>`}).join('');
}
function viewShared(){
  const list=S.sites.filter(s=>s.pid===null);
  return`<h1>共用打卡地點</h1>${M()}<div class="card"><p class="mute small" style="margin-top:0">設一次、所有員工都能用，例如北區辦公室、常去的學校或安親班。每個地點的打卡範圍可以各自調整。</p>${list.map(siteEditor).join('')||'<div class="mute">還沒有共用地點</div>'}<button id="addshared" style="margin-top:8px">＋ 新增共用地點</button></div>`;
}
let AREC={pid:'',...REC};
function viewARec(){const ppl=activePeople();if(!ppl.length)return'<h1>出勤紀錄</h1><div class="card mute">還沒有人員</div>';if(!person(AREC.pid))AREC.pid=ppl[0].id;
  return`<h1>出勤紀錄</h1>${M()}<div class="row"><select id="apid" style="width:auto">${ppl.map(p=>`<option value="${p.id}" ${p.id===AREC.pid?'selected':''}>${esc(p.name)}</option>`).join('')}</select>${ymSel('ary','arm',AREC.y,AREC.m)}<button class="line sm" id="exa">匯出（CSV）</button></div>${tracked(person(AREC.pid))?'':'<div class="msg note small">這位還沒註冊帳號，沒有打卡資料。</div>'}${recTable(AREC.pid,AREC.y,AREC.m)}
  <div class="card"><h2>補登打卡</h2><p class="mute small">忘記打卡時由管理員補一筆（標示「補登」，沒有定位）。</p><div class="g2"><div><label>日期</label>${dpBtn('cd',CF.date,{max:today()})}</div><div><label>類型</label><select data-cf="type"><option value="in" ${CF.type==='in'?'selected':''}>上班</option><option value="out" ${CF.type==='out'?'selected':''}>下班</option></select></div></div><label>時間</label><div class="row" style="flex-wrap:nowrap"><select data-cf="h">${Array.from({length:24},(_,i)=>`<option ${CF.h===P2(i)?'selected':''}>${P2(i)}</option>`).join('')}</select>:<select data-cf="m">${Array.from({length:12},(_,i)=>`<option ${CF.m===P2(i*5)?'selected':''}>${P2(i*5)}</option>`).join('')}</select></div><label>原因 *</label><input data-cf="reason" value="${esc(CF.reason)}"><button style="margin-top:10px" id="cok">補登</button></div>`+(UI.det?viewDet():'')}
function viewReview(){
  const lv=S.leaves.filter(l=>l.status==='pending'),mp=S.punches.filter(p=>p.review==='pending').sort((a,b)=>b.ts-a.ts);
  return`<h1>審核</h1>${M()}<div class="card"><h2>請假 ${lv.length?`<span class="tag t-late">待核准 ${lv.length}</span>`:''}</h2>${lv.map(l=>`<div style="border-bottom:1px solid var(--line);padding:10px 0"><b>${esc(pname(l.pid))}</b>　${l.start}（${WD[wd(l.start)]}）・${UN[l.unit]}　<span class="tag t-approved">已跟老闆報備</span><div class="row" style="margin-top:6px"><button class="sm" data-lok="${l.id}">核准</button><input style="flex:1;min-width:120px" placeholder="退回原因（必填）" id="rj${l.id}"><button class="line sm" data-lno="${l.id}">退回</button></div></div>`).join('')||'<div class="mute">沒有待核准的請假</div>'}</div>
  <div class="card"><h2>手動打卡 ${mp.length?`<span class="tag t-late">待審核 ${mp.length}</span>`:''}</h2><p class="mute small" style="margin-top:0">「其他打卡」和超出範圍按「我在外面工作」的紀錄。退回的紀錄不算出勤。</p>${mp.map(p=>`<div style="border-bottom:1px solid var(--line);padding:10px 0"><b>${esc(pname(p.pid))}</b>　${p.date} ${hm(p.min)}・${TN[p.type]}<div class="small">${esc((p.purpose||'')+'：'+(p.place||''))}${p.note?' · '+esc(p.note):''}${p.dist!=null?` · 當時距「${esc(p.siteName||'')}」${money(p.dist)} 公尺`:''}${p.lat!=null?` · <a href="${mapUrl(p.lat,p.lng)}" target="_blank" rel="noopener">地圖</a>`:' · 無定位'}</div><div class="row" style="margin-top:6px"><button class="sm" data-pok="${p.id}">核可</button><input style="flex:1;min-width:120px" placeholder="退回原因（必填）" id="pj${p.id}"><button class="line sm" data-pno="${p.id}">退回</button></div></div>`).join('')||'<div class="mute">沒有待審核的手動打卡</div>'}</div>`;
}
let STY=pd(today())[0];
function viewStat(){const Y=pd(today())[0];
  return`<h1>特休／請假統計</h1><div class="row"><select id="sty" style="width:110px">${[Y+1,Y,Y-1,Y-2].map(i=>`<option ${i===STY?'selected':''} value="${i}">${i} 年</option>`).join('')}</select></div><div class="card scroll"><table><thead><tr><th>姓名</th><th>到職日</th><th>本期特休週期</th><th>依法應有特休</th><th>${STY} 年已請假（天）</th></tr></thead><tbody>${activePeople().map(p=>{const c=curPeriod(p.id),used=S.leaves.filter(l=>l.pid===p.id&&l.status==='approved'&&l.start.startsWith(String(STY))).reduce((a,l)=>a+eachD(l.start,l.end).reduce((s,d)=>s+leaveDaysOn(l,d),0),0);
  return`<tr><td>${esc(p.name)}</td><td>${p.hire||'<span style="color:var(--bad)">未填</span>'}</td><td class="small">${c?c.start+'～'+c.end:p.hire?periodAt(p.hire,0).start+' 起':'—'}</td><td>${c?c.days+' 日':'—'}</td><td>${used||'—'}</td></tr>`}).join('')}</tbody></table></div>`}
let EX={y:REC.y,m:REC.m};
function viewExp(){return`<h1>匯出</h1><div class="card"><div class="row">${ymSel('ey','em',EX.y,EX.m)}</div><div class="row" style="margin-top:12px"><button id="eatt">全員出勤明細（CSV）</button><button class="line" id="elv">請假紀錄（CSV）</button></div></div>`}
function exportAtt(y,m,pids){
  const[from,to]=mRange(y,m),r=[['日期','星期','姓名','上班','下班','遲到分鐘','早退分鐘','狀態','上班距離(公尺)','上班精準度','下班距離(公尺)','下班精準度','手動打卡']];
  pids.forEach(pid=>eachD(from,to).filter(isWeekday).forEach(d=>{const e=evalDay(d,pid);if(e.st==='future')return;if(e.st==='hol')return r.push([d,'週'+WD[wd(d)],pname(pid),'','','','',holName(d)+' 放假一天']);const a=e.ps.find(p=>p.type==='in'),b=e.ps.find(p=>p.type==='out');
    r.push([d,'週'+WD[wd(d)],pname(pid),a?hm(a.min):'',b?hm(b.min):'',e.late||'',e.early||'',SL[e.st][0],a?.dist??'',a?.acc??'',b?.dist??'',b?.acc??'',e.ps.filter(p=>p.manual).map(p=>`${hm(p.min)} ${p.purpose||''}：${p.place||''}（${({pending:'待審核',ok:'已核可',rejected:'已退回'})[p.review]||''}）`).join('；')])}));
  saveCsv(`出勤明細_${y}-${P2(m)}.csv`,r);
}
function viewSet(){
  const tH=v=>`<select data-set="${v}">${[...Array(24).keys()].map(i=>`<option ${P2(i)===SET[v].slice(0,2)?'selected':''}>${P2(i)}</option>`).join('')}</select>`;
  const Y=pd(today())[0],list=Object.entries(Object.assign({},HOL,SET.holExtra)).filter(([d])=>d>=Y+'-01-01').sort();
  return`<h1>設定</h1>${M()}<div class="card"><h2>員工註冊邀請碼</h2><p class="mute small" style="margin-top:0">員工第一次註冊時要輸入。不設定就無法註冊。</p><div class="row"><input id="inv" value="${esc(S.invite)}" placeholder="例如 king2026" style="flex:1"><button id="invok">儲存</button></div>${S.invite?`<div class="mute small" style="margin-top:6px">網址：<b>${esc(location.origin+location.pathname)}</b>　邀請碼：<b>${esc(S.invite)}</b></div>`:''}</div>
  <div class="card"><div class="g2"><div><label>上班時間（時）</label>${tH('start')}</div><div><label>下班時間（時）</label>${tH('end')}</div></div><div class="g2"><div><label>遲到寬限</label><select data-set="grace">${[0,5,10,15,20,30].map(v=>`<option value="${v}" ${+SET.grace===v?'selected':''}>${v} 分鐘</option>`).join('')}</select></div><div><label>新地點預設範圍</label><select data-set="defaultRadius">${[50,100,150,200,300,500].map(v=>`<option value="${v}" ${+SET.defaultRadius===v?'selected':''}>${v} 公尺</option>`).join('')}</select></div></div><button style="margin-top:12px" id="setok">儲存</button></div>
  <div class="card scroll"><h2>國定假日（平日放假）</h2><table><tbody>${list.map(([d,n])=>{const off=(SET.holOff||[]).includes(d);return`<tr style="${off?'opacity:.5':''}"><td>${d}（${WD[wd(d)]}）</td><td>${esc(n)}${SET.holExtra[d]?' <span class="tag t-off">自訂</span>':''}</td><td>${SET.holExtra[d]?`<button class="line sm" data-holdel="${d}">刪除</button>`:`<button class="line sm" data-holtog="${d}">${off?'恢復放假':'改為上班'}</button>`}</td></tr>`}).join('')}</tbody></table><h3>新增公司公休</h3><div class="g2"><div><label>日期</label>${dpBtn('hol',HF.date)}</div><div><label>名稱</label><input id="hfn" value="${esc(HF.name)}"></div></div><button class="line sm" style="margin-top:8px" id="holadd">新增</button></div>`;
}

/* ================= 會計（限管理員） ================= */
const prevYM=()=>{const[y,m]=pd(addM(today(),-1));return{y,m}};let SM=prevYM(),PM=prevYM();
function viewStaff(){const t=today(),yrs=h=>{if(!h||h>t)return h?'尚未到職':'—';const[a,b,c]=pd(h),[x,y,z]=pd(t);const mo=(x-a)*12+(y-b)-(z<c?1:0);return(mo>=12?Math.floor(mo/12)+' 年 ':'')+(mo%12)+' 個月'};
  const ppl=activePeople();
  return`<h1>員工資料</h1>${M()}<div class="card scroll"><table><thead><tr><th>#</th><th>姓名</th><th>到職日</th><th>年資</th><th>本薪</th></tr></thead><tbody>${ppl.map((p,i)=>`<tr><td>${i+1}</td><td>${esc(p.name)}</td><td style="min-width:190px">${dpBtn('hire:'+p.id,p.hire)}</td><td class="small">${yrs(p.hire)}</td><td><input style="width:110px" inputmode="numeric" data-pay="base" data-pid="${p.id}" value="${+payOf(p).base||''}"></td></tr>`).join('')}</tbody><tfoot><tr><td></td><td colspan="3"><b>共 ${ppl.length} 人</b></td><td><b>${money(ppl.reduce((a,p)=>a+(+payOf(p).base||0),0))}</b></td></tr></tfoot></table></div><p class="mute small">新增或停用人員請到「管理員 → 人員與地址」。</p>`}
function viewSlip(){
  const ym=ymOf(SM.y,SM.m),pv=prevYM(),pym=ymOf(pv.y,pv.m),rows=activePeople().map(p=>({p,r:payCalc(p.id,SM.y,SM.m),a:adjOf(ym,p.id),hr:payOf(p).mode==='hourly'})),bl=rows.filter(x=>x.r.blocked);
  let h=`<h1>薪資單</h1>${M()}`;if(!rows.length)return h+'<div class="card">還沒有員工。</div>';
  if(!S.kv['slip:'+pym])h+=`<div class="banner">📄 ${pv.m} 月份薪資單還沒產生。<button class="sm" style="margin-left:8px" data-genym="${pv.y}-${pv.m}">立即產生</button></div>`;
  h+=`<div class="row" style="margin-top:12px">${ymSel('sy','smo',SM.y,SM.m)}<span class="mute small">民國 ${SM.y-1911} 年 ${SM.m} 月</span></div>`;
  if(bl.length)h+=`<div class="msg err"><b>${bl.length} 位無法產生薪資單，請人員補齊：</b>${bl.map(({p,r})=>`<div class="small">・${esc(p.name)}：${r.absentD.length?'曠職 '+r.absentD.map(md).join('、'):''}${r.absentD.length&&r.missD.length?'；':''}${r.missD.length?'缺卡 '+r.missD.map(md).join('、'):''}</div>`).join('')}</div>`;
  const ni=(p,a,k,w=74)=>`<input style="width:${w}px" inputmode="decimal" data-adj="${k}" data-pid="${p.id}" value="${+a[k]||''}" placeholder="0">`;
  h+=`<div class="card scroll"><p class="mute small" style="margin-top:0">本薪、勞保、健保自動帶入；有帳號的員工請假天數依核准的請假自動計算，還沒註冊的人在「請假(天)」手動選。</p><table><thead><tr><th>姓名</th><th>本薪</th><th>獎金</th><th>課程費</th><th>車資</th><th>代墊費</th><th>勞保</th><th>健保</th><th>颱風假</th><th>請假(天)</th><th>請假扣款</th><th>員購</th><th>備註</th><th>應領</th><th>應扣</th><th>實領</th><th></th></tr></thead><tbody>${rows.map(({p,r,a,hr})=>`<tr class="${r.blocked?'fr':''}"><td style="white-space:nowrap">${esc(p.name)}</td><td>${hr?`${ni(p,a,'hours',60)}<div class="mute small">小時</div>`:''}${money(r.it.base)}</td><td>${ni(p,a,'bonus')}</td><td>${ni(p,a,'course')}</td><td>${ni(p,a,'car')}</td><td>${ni(p,a,'adv')}</td><td>${money(r.it.li)}</td><td>${money(r.it.hi)}</td><td>${ni(p,a,'typhoon')}</td><td>${r.tracked?r.lvDays:`<select data-adj="pDays" data-pid="${p.id}" style="width:70px;padding:6px">${Array.from({length:31},(_,i)=>i/2).map(v=>`<option value="${v}" ${+a.pDays===v?'selected':''}>${v}</option>`).join('')}</select>`}</td><td>${money(r.it.leave)}</td><td>${ni(p,a,'shop')}</td><td><textarea style="min-height:40px;width:160px" data-adj="note" data-pid="${p.id}">${esc(a.note)}</textarea>${r.notes.length?`<div class="mute small">${r.notes.map(esc).join('<br>')}</div>`:''}</td><td>${money(r.gross)}</td><td>${money(r.dedTotal)}</td><td><b style="color:#e00000">${money(r.net)}</b></td><td>${r.blocked?'<span class="tag t-fence">待補齊</span>':`<button class="line sm" data-slip="${p.id}">PDF</button>`}</td></tr>`).join('')}</tbody></table></div>`;
  return h+`<button id="slipall">下載 ${SM.m} 月薪資單（ZIP，每人一個 PDF，共 ${rows.length-bl.length} 份）</button><p class="mute small">${S.kv['slip:'+ym]?'已於 '+S.kv['slip:'+ym]+' 產生過。':''}</p>`;
}
function viewPaid(){
  const ym=ymOf(PM.y,PM.m),rows=activePeople().map(p=>({p,r:payCalc(p.id,PM.y,PM.m),rec:payRecOf(ym,p.id)})),tot=rows.filter(x=>x.rec.status==='paid').reduce((a,x)=>a+(x.rec.amount??x.r.net),0);
  const months=[...new Set(Object.keys(S.kv).filter(k=>k.startsWith('payment:')).map(k=>k.split(':')[1]))].sort().reverse();
  return`<h1>支付紀錄</h1>${M()}<div class="row">${ymSel('py','pmo',PM.y,PM.m)}<button class="line sm" id="payall">本月全部標記已付（今天）</button><button class="line sm" id="payexp">匯出（CSV）</button></div>
  <div class="kpi" style="margin:12px 0"><div><b>${rows.filter(x=>x.rec.status==='paid').length} / ${rows.length}</b><span>已付人數</span></div><div><b>${money(tot)}</b><span>已付金額</span></div><div><b>${money(rows.reduce((a,x)=>a+x.r.net,0))}</b><span>本月應付合計</span></div></div>
  <div class="card scroll"><table><thead><tr><th>姓名</th><th>實領</th><th>狀態</th><th>支付日期</th><th>方式</th><th>備註</th></tr></thead><tbody>${rows.map(({p,r,rec})=>`<tr><td>${esc(p.name)}</td><td>${money(rec.status==='paid'&&rec.amount!=null?rec.amount:r.net)}</td><td><select data-prs="${p.id}"><option value="unpaid" ${rec.status!=='paid'?'selected':''}>未付</option><option value="paid" ${rec.status==='paid'?'selected':''}>已付</option></select></td><td style="min-width:170px">${dpBtn('pay:'+ym+':'+p.id,rec.date)}</td><td><select data-prm="${p.id}">${['轉帳','現金','其他'].map(o=>`<option ${rec.method===o?'selected':''}>${o}</option>`).join('')}</select></td><td><input data-prn="${p.id}" value="${esc(rec.note)}"></td></tr>`).join('')}</tbody></table></div>
  <div class="card"><h2>歷月支付紀錄</h2>${months.length?`<table>${months.map(k=>{const v=Object.keys(S.kv).filter(x=>x.startsWith('payment:'+k+':')).map(x=>S.kv[x]).filter(x=>x.status==='paid');return`<tr><td>${k}</td><td>${v.length} 人</td><td>${money(v.reduce((a,x)=>a+(x.amount||0),0))}</td></tr>`}).join('')}</table>`:'<div class="mute">還沒有紀錄</div>'}</div>`;
}
function viewPaySet(){const n=(p,k,ph)=>`<input style="width:100px" inputmode="numeric" data-pay="${k}" data-pid="${p.id}" value="${+payOf(p)[k]||''}" placeholder="${ph||''}">`;
  return`<h1>薪資設定</h1>${M()}<div class="card"><div class="g2"><div><label>公司名稱（印在薪資單上）</label><input id="pco" value="${esc(SET.company)}"></div><div><label>每月發薪日</label><select id="ppd">${Array.from({length:31},(_,i)=>`<option value="${i+1}" ${+SET.payday===i+1?'selected':''}>次月 ${i+1} 日</option>`).join('')}</select></div></div><button style="margin-top:12px" id="paysave">儲存</button></div>
  <div class="card scroll"><table><thead><tr><th>姓名</th><th>單位</th><th>計薪</th><th>本薪／時薪</th><th>勞保</th><th>健保</th><th>請假每日扣款</th></tr></thead><tbody>${activePeople().map(p=>{const y=payOf(p);return`<tr><td>${esc(p.name)}</td><td><input style="width:100px" data-pay="unit" data-pid="${p.id}" value="${esc(y.unit)}"></td><td><select data-pay="mode" data-pid="${p.id}"><option value="monthly" ${y.mode==='monthly'?'selected':''}>月薪</option><option value="hourly" ${y.mode==='hourly'?'selected':''}>時薪</option></select></td><td>${y.mode==='hourly'?n(p,'hourly','時薪'):n(p,'base','月薪')}</td><td>${n(p,'li')}</td><td>${n(p,'hi')}</td><td>${y.mode==='hourly'?'—':n(p,'dayRate',y.base?'預設 '+Math.round(y.base/30):'本薪÷30')}</td></tr>`}).join('')}</tbody></table></div><div class="legal">請假每日扣款留空＝本薪 ÷ 30。請假整天扣 1 天、半天扣半天。薪資資料只有管理員帳號讀得到。</div>`}

/* ================= 事件 ================= */
function bind(){}  // 事件一律用委派（document 上的監聽），這裡保留給相容
const parseCoord=v=>{const m=v.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/)||v.match(/[?&](?:q|ll|query)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/)||v.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)||v.match(/(-?\d{1,2}\.\d+)\s*[,，]\s*(-?\d{2,3}\.\d+)/);if(!m)return null;const lat=+m[1],lng=+m[2];return Math.abs(lat)<=90&&Math.abs(lng)<=180?{lat,lng}:null};
const siteById=id=>S.sites.find(s=>s.id===id);
async function genSlips(pids,y,m,btn){
  const ok=pids.filter(pid=>!payCalc(pid,y,m).blocked),skip=pids.length-ok.length;if(!ok.length)return err('沒有可產生的薪資單（有曠職或缺卡的人要先補齊）');
  if(btn){btn.disabled=true;btn.textContent='產生中…'}const file=pid=>`薪資單_${y}-${P2(m)}_${pname(pid)}.pdf`;
  await run(async()=>{if(ok.length===1)saveBlob(file(ok[0]),await slipPdf(ok[0],y,m));else{const JSZip=await loadLib('JSZip','https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'),z=new JSZip();for(const pid of ok)z.file(file(pid),await slipPdf(pid,y,m));saveBlob(`薪資單_${y}-${P2(m)}.zip`,await z.generateAsync({type:'blob'}))}
    if(pids.length>1)await API.kvSet('slip:'+ymOf(y,m),today()+' '+hm(nowMin()))},`已產生 ${ok.length} 份薪資單${skip?`；${skip} 位因曠職或缺卡未產生`:''}`);
}
document.addEventListener('click',async e=>{
  const t=e.target.closest('button,a,[data-goto],[data-pdet]');if(!t)return;const d=t.dataset,id=t.id;
  if(t.tagName==='A'&&(d.pdet||id==='forgot'))e.preventDefault();
  /* 日曆 */
  if(d.dp){const[y,m]=pd(d.v||today());UI.cal={key:d.dp,v:d.v,y,m,min:d.min,max:d.max};return render()}
  if(d.cd){dpSet(UI.cal.key,d.cd);UI.cal=null;return render()}
  if(id==='cprev'||id==='cnext'){const[y,m]=pd(addM(UI.cal.y+'-'+P2(UI.cal.m)+'-01',id==='cprev'?-1:1));UI.cal.y=y;UI.cal.m=m;return render()}
  if(id==='ctoday'){const x=today();if((UI.cal.min&&x<UI.cal.min)||(UI.cal.max&&x>UI.cal.max))return;dpSet(UI.cal.key,x);UI.cal=null;return render()}
  if(id==='cclose'){UI.cal=null;return render()}
  /* 框架 */
  if(d.role){UI.role=d.role;UI.tab=TABS[d.role][0][0];UI.msg=null;return render()}
  if(d.t){UI.tab=d.t;UI.msg=null;UI.det=null;return render()}
  if(d.goto){UI.role='admin';UI.tab=d.goto;return render()}
  if(id==='logout'){await sb.auth.signOut();S.me=null;S.session=null;UI.msg=null;return render()}
  if(d.am){UI.authMode=d.am;UI.msg=null;return render()}
  if(id==='auok'){const v=k=>(($(k)||{}).value??UI.f[k]??'');const a={email:v('au_email').trim(),pw:v('au_pw'),name:v('au_name').trim(),invite:v('au_inv').trim()};UI.busy=true;render();try{await doAuth(a)}finally{UI.busy=false;render()}return}
  if(id==='forgot'){const em=(($('au_email')||{}).value||UI.f.au_email||'').trim();if(!em)return err('請先填 Email');const{error}=await sb.auth.resetPasswordForEmail(em,{redirectTo:location.origin+location.pathname});UI.msg=error?['err',error.message]:['good','已寄出重設密碼信，請到信箱點連結'];return render()}
  if(id==='npok'){const a=$('np1').value,b=$('np2').value;if(a.length<8)return err('密碼至少 8 碼');if(a!==b)return err('兩次密碼不一樣');const{error}=await sb.auth.updateUser({password:a});if(error)return err(error);UI.authMode='login';UI.msg=['good','密碼已更新'];return boot()}
  if(id==='agree')return run(()=>API.consent());
  if(d.pdet){UI.det=d.pdet;return render()}
  if(id==='detclose'||id==='detbg'){UI.det=null;return render()}
  /* 打卡 */
  if(id==='bin')return startPunch('in');if(id==='bout')return startPunch('out');if(id==='bvis')return startPunch('visit');
  if(id==='retry')return startPunch(UI.pend.type);
  if(id==='cancel'){UI.pend=null;return render()}
  if(id==='demo'&&isAdmin()){UI.pend={type:UI.pend.type,demo:true,f:{}};return render()}
  if(id==='rw'){UI.pend.remoteMode=true;return render()}
  if(id==='ok')return confirmPunch();
  /* 請假 */
  if(d.seg){LF.unit=d.seg;return render()}
  if(id==='lok'){if(!LF.ok||!isWork(LF.start))return;const n={pid:S.me.id,unit:LF.unit,start:LF.start,end:LF.start,hours:LF.unit==='day'?8:4};
    const clash=S.leaves.some(l=>l.pid===n.pid&&['pending','approved'].includes(l.status)&&l.start===n.start&&(l.unit==='day'||n.unit==='day'||l.unit===n.unit));if(clash)return err('這天這個時段已經請過假了');
    n.no='L'+today().replaceAll('-','')+'-'+Math.floor(1000+Math.random()*9000);LF.ok=false;return run(()=>API.addLeave(n),`已送出請假：${n.start} ${UN[n.unit]}`)}
  if(d.lcancel)return run(()=>API.delLeave(d.lcancel),'已撤銷');
  /* 審核 */
  if(d.lok)return run(async()=>{await API.updLeave(d.lok,{status:'approved',decided_at:new Date().toISOString()});Object.assign(S.leaves.find(l=>l.id===d.lok),{status:'approved'})},'已核准');
  if(d.lno){const r=$('rj'+d.lno).value.trim();if(!r)return err('退回必須填寫原因');return run(async()=>{await API.updLeave(d.lno,{status:'rejected',reject_reason:r,decided_at:new Date().toISOString()});Object.assign(S.leaves.find(l=>l.id===d.lno),{status:'rejected',reason2:r})},'已退回')}
  if(d.pok)return run(async()=>{await API.updPunch(d.pok,{review:'ok'});S.punches.find(p=>p.id===d.pok).review='ok'},'已核可');
  if(d.pno){const r=$('pj'+d.pno).value.trim();if(!r)return err('退回必須填寫原因');return run(async()=>{await API.updPunch(d.pno,{review:'rejected',review_note:r});Object.assign(S.punches.find(p=>p.id===d.pno),{review:'rejected',reviewNote:r})},'已退回')}
  /* 人員與地點 */
  if(id==='newpok'){const n=$('newp').value.trim();if(!n)return err('請填姓名');return run(()=>API.savePerson({name:n}),'已新增 '+n)}
  if(d.open){OPEN=OPEN===d.open?'':d.open;return render()}
  if(d.addsite)return run(()=>API.saveSite({pid:d.addsite,name:'打卡地址',radius:SET.defaultRadius}));
  if(id==='addshared')return run(()=>API.saveSite({pid:null,name:'新的共用地點',radius:SET.defaultRadius}));
  if(d.delsite){if(!t.dataset.arm){t.dataset.arm=1;t.textContent='再按一次確定刪除';return}return run(()=>API.delSite(d.delsite),'已刪除')}
  if(d.delp){if(!t.dataset.arm){t.dataset.arm=1;t.textContent='再按一次確定刪除（連同打卡與請假）';return}return run(()=>API.delPerson(d.delp),'已刪除')}
  if(d.coordok){const v=(document.querySelector(`[data-coord="${d.coordok}"]`)||{}).value||'',c=parseCoord(v.trim());if(!c)return err('看不懂這個座標。請貼「24.80123, 120.97123」這種格式（短網址 maps.app.goo.gl 讀不到）');const s=siteById(d.coordok);Object.assign(s,c);return run(()=>API.saveSite(s),'已設定座標')}
  if(d.here){try{const l=await locate(),s=siteById(d.here);s.lat=l.lat;s.lng=l.lng;if(!s.addr)s.addr=await revGeo(l);return run(()=>API.saveSite(s),`已用目前位置設定（精準度 ±${Math.round(l.acc)} 公尺，請確認人在現場）`)}catch(x){return err(x.message)}}
  if(d.geo){const s=siteById(d.geo);if(!s.addr)return err('請先填地址');try{UI.geo=UI.geo||{};UI.geo[s.id]=await nom('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=tw&accept-language=zh-TW&q='+encodeURIComponent(s.addr));UI.msg=UI.geo[s.id].length?null:['err','查不到這個地址，請寫得更完整，或用貼上座標']}catch(x){UI.msg=['err','查詢失敗，請改用貼上座標']}return render()}
  if(d.pick){const[sid,k]=d.pick.split(':'),s=siteById(sid),r=UI.geo[sid][+k];s.lat=+r.lat;s.lng=+r.lon;UI.geo[sid]=[];return run(()=>API.saveSite(s),'已設定座標')}
  /* 出勤紀錄、補登 */
  if(id==='exa')return exportAtt(AREC.y,AREC.m,[AREC.pid]);
  if(id==='cok'){const pid=AREC.pid,r=(CF.reason||'').trim();if(!r)return err('請填寫原因');if(validPunches(pid,CF.date).some(p=>p.type===CF.type))return err('該日已有這個類型的打卡');const min=tm(CF.h+':'+CF.m);
    return run(async()=>{const row={...fromP({pid,date:CF.date,min,ts:Date.parse(CF.date+'T00:00:00+08:00')+min*6e4,type:CF.type,address:'（管理員補登）：'+r}),corrected:true};const{data,error}=await sb.from('punches').insert(row).select('*').single();if(error)throw error;S.punches.push(toP(data));CF.reason=''},'已補登')}
  if(id==='eatt')return exportAtt(EX.y,EX.m,activePeople().filter(tracked).map(p=>p.id));
  if(id==='elv'){const r=[['單號','姓名','日期','時段','狀態','退回原因']];S.leaves.forEach(l=>r.push([l.no,pname(l.pid),l.start,UN[l.unit],l.status,l.reason2||'']));return saveCsv('請假紀錄.csv',r)}
  /* 設定 */
  if(id==='invok'){const c=$('inv').value.trim();return run(()=>API.setInvite(c),'邀請碼已儲存')}
  if(id==='setok'){if(tm(SET.start)>=tm(SET.end))return err('上班時間要早於下班時間');return run(()=>API.saveSet(),'已儲存')}
  if(id==='holadd'){if(!HF.date||!HF.name.trim())return err('請選日期並填名稱');SET.holExtra={...SET.holExtra,[HF.date]:HF.name.trim()};SET.holOff=(SET.holOff||[]).filter(x=>x!==HF.date);HF={date:'',name:''};return run(()=>API.saveSet(),'已新增公休')}
  if(d.holdel){const o={...SET.holExtra};delete o[d.holdel];SET.holExtra=o;return run(()=>API.saveSet())}
  if(d.holtog){const x=d.holtog,o=SET.holOff||[];SET.holOff=o.includes(x)?o.filter(y=>y!==x):[...o,x];return run(()=>API.saveSet())}
  /* 會計 */
  if(d.slip)return genSlips([d.slip],SM.y,SM.m,t);
  if(id==='slipall')return genSlips(activePeople().map(p=>p.id),SM.y,SM.m,t);
  if(d.genym){const[y,m]=d.genym.split('-').map(Number);SM={y,m};return genSlips(activePeople().map(p=>p.id),y,m,t)}
  if(id==='payall'){const ym=ymOf(PM.y,PM.m);return run(async()=>{for(const p of activePeople()){const r=payRecOf(ym,p.id);if(r.status!=='paid'){r.status='paid';r.date=r.date||today();r.amount=payCalc(p.id,PM.y,PM.m).net;await API.kvSet(`payment:${ym}:${p.id}`,r)}}},'已全部標記為已付')}
  if(id==='payexp'){const rows=[['月份','姓名','實領','狀態','支付日期','方式','備註']];Object.keys(S.kv).filter(k=>k.startsWith('payment:')).sort().forEach(k=>{const[,ym,pid]=k.split(':'),r=S.kv[k];rows.push([ym,pname(pid),r.amount??'',r.status==='paid'?'已付':'未付',r.date,r.method,r.note])});return saveCsv('薪資支付紀錄.csv',rows)}
  if(id==='paysave'){const co=$('pco').value.trim(),pdv=+$('ppd').value;SET.company=co||'皇藝文創有限公司';SET.payday=pdv;return run(()=>API.saveSet(),'已儲存')}
});
document.addEventListener('input',e=>{const d=e.target.dataset;if(d.keep)UI.f[d.keep]=e.target.value;if(d.pf&&UI.pend)UI.pend.f[d.pf]=e.target.value;if(d.cf)CF[d.cf]=e.target.value;if(e.target.id==='hfn')HF.name=e.target.value});
document.addEventListener('change',async e=>{
  const t=e.target,d=t.dataset,v=t.value;
  if(t.id==='calbg')return;
  if(t.id==='cy'){UI.cal.y=+v;return render()}if(t.id==='cmo'){UI.cal.m=+v;return render()}
  if(d.pf&&UI.pend){UI.pend.f[d.pf]=v;return}
  if(d.cf){CF[d.cf]=v;return}
  if(t.id==='lck'){LF.ok=t.checked;return render()}
  if(t.id==='ry'||t.id==='rm'){REC[t.id==='ry'?'y':'m']=+v;await API.ensureMonth(REC.y,REC.m).catch(err);return render()}
  if(t.id==='apid'){AREC.pid=v;return render()}
  if(t.id==='ary'||t.id==='arm'){AREC[t.id==='ary'?'y':'m']=+v;await API.ensureMonth(AREC.y,AREC.m).catch(err);return render()}
  if(t.id==='sty'){STY=+v;return render()}
  if(t.id==='ey'||t.id==='em'){EX[t.id==='ey'?'y':'m']=+v;return API.ensureMonth(EX.y,EX.m).catch(err)}
  if(t.id==='sy'||t.id==='smo'){SM[t.id==='sy'?'y':'m']=+v;await API.ensureMonth(SM.y,SM.m).catch(err);return render()}
  if(t.id==='py'||t.id==='pmo'){PM[t.id==='py'?'y':'m']=+v;await API.ensureMonth(PM.y,PM.m).catch(err);return render()}
  if(d.set){SET[d.set]=['grace','defaultRadius'].includes(d.set)?+v:v+':00';return}
  if(d.pe){const p=person(d.pid);p[d.pe]=d.pe==='active'?v==='1':v;return run(()=>API.savePerson(p))}
  if(d.sf){const s=siteById(d.sid);s[d.sf]=d.sf==='radius'?+v:v;return run(()=>API.saveSite(s))}
  if(d.pay){const p=person(d.pid),y=payOf(p);y[d.pay]=['mode','unit'].includes(d.pay)?v:+v||0;kvSoon('pay:'+p.id,y);return render()}
  if(d.adj){const ym=ymOf(SM.y,SM.m),a=adjOf(ym,d.pid);a[d.adj]=d.adj==='note'?v:+v||0;kvSoon(`adj:${ym}:${d.pid}`,a);return render()}
  const ym=ymOf(PM.y,PM.m);
  if(d.prs){const r=payRecOf(ym,d.prs);r.status=v;if(v==='paid'){r.date=r.date||today();r.amount=payCalc(d.prs,PM.y,PM.m).net}else r.amount=null;kvSoon(`payment:${ym}:${d.prs}`,r);return render()}
  if(d.prm){const r=payRecOf(ym,d.prm);r.method=v;kvSoon(`payment:${ym}:${d.prm}`,r);return}
  if(d.prn){const r=payRecOf(ym,d.prn);r.note=v;kvSoon(`payment:${ym}:${d.prn}`,r);return}
});
document.addEventListener('click',e=>{if(e.target.id==='calbg'){UI.cal=null;render()}if(e.target.id==='detbg'){UI.det=null;render()}});

/* ================= 啟動 ================= */
async function boot(){
  try{S.session=await API.session();if(S.session&&UI.authMode!=='reset'){$('app').innerHTML='<div class="auth mute">載入中…</div>';await API.loadAll();if(isAdmin()&&UI.role==='emp'&&UI.tab==='punch'){}}}
  catch(e){return err(e)}
  render();
}
function init(){
  if(!CFG.SUPABASE_URL||!CFG.SUPABASE_ANON_KEY||!window.supabase){render();return}
  sb=window.supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  sb.auth.onAuthStateChange((ev)=>{if(ev==='PASSWORD_RECOVERY'){UI.authMode='reset';render()}});
  boot();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
if(typeof window!=='undefined'&&!window.__TEST__)window.addEventListener('DOMContentLoaded',init);
