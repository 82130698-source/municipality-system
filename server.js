'use strict';
// Municipality Management System - zero-dependency server (Node >= 22.5)
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const PORT=+process.env.PORT||3000,DATA=process.env.DATA_DIR||path.join(__dirname,'data');
fs.mkdirSync(DATA,{recursive:true});
const db=new DatabaseSync(path.join(DATA,'municipality.db'));
db.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
const kf=path.join(DATA,'secret.key');if(!fs.existsSync(kf))fs.writeFileSync(kf,crypto.randomBytes(32).toString('hex'),{mode:0o600});
const SECRET=fs.readFileSync(kf,'utf8');
const NUM=new Set(['step','year','rental','sewer','transfer','penalty','paid']);
const T={
 requests:{p:'R-',cols:['citizen','type','subject','date','status'],w:['admin','clerk'],k:'Registered'},
 permits:{p:'B-',cols:['applicant','kind','step','status','date'],w:['admin','clerk','engineer'],k:'Application'},
 properties:{p:'P-',cols:['owner','block','address','zone'],w:['admin','cashier','clerk'],k:'Property added'},
 fees:{p:'f',cols:['prop','year','rental','sewer','transfer','penalty','paid'],w:['admin','cashier'],k:'Updated'},
 work_orders:{p:'W-',cols:['task','team','status','date'],w:['admin','engineer'],k:'Work order'},
 documents:{p:'D-',cols:['title','type','date'],w:['admin','clerk'],k:'Archived'}};
const ROLES=['admin','clerk','engineer','cashier','viewer'];
const today=()=>new Date().toISOString().slice(0,10);
const hash=(pw,salt=crypto.randomBytes(16).toString('hex'))=>salt+':'+crypto.scryptSync(pw,salt,64).toString('hex');
const check=(pw,h)=>{const[s,x]=h.split(':');const y=crypto.scryptSync(pw,s,64).toString('hex');return crypto.timingSafeEqual(Buffer.from(x),Buffer.from(y))};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const sign=s=>crypto.createHmac('sha256',SECRET).update(s).digest('base64url');
const issue=u=>{const b=b64({id:u.id,exp:Date.now()+12*3600e3});return b+'.'+sign(b)};
function auth(req){const m=(req.headers.authorization||'').match(/^Bearer (.+)\.(.+)$/);if(!m||sign(m[1])!==m[2])return null;
 try{const p=JSON.parse(Buffer.from(m[1],'base64url'));if(p.exp<Date.now())return null;const u=db.prepare('SELECT id,username,name,role FROM users WHERE id=? AND active=1').get(p.id);return u||null}catch{return null}}
const audit=(u,k,ref)=>db.prepare('INSERT INTO audit(ts,user,k,ref) VALUES(?,?,?,?)').run(Date.now(),u.name||u.username,k,ref||'');
const nextId=(t,p)=>{const r=db.prepare(`SELECT MAX(CAST(SUBSTR(id,?) AS INTEGER)) m FROM ${t}`).get(p.length+1);return p+(Math.max(1000,r.m||0)+1)};
function clean(cfg,b,partial){const o={};for(const c of cfg.cols){if(!(c in b)){if(!partial&&c==='date')o.date=today();continue}let v=b[c];if(NUM.has(c)){v=Number(v);if(!Number.isFinite(v))throw 400}else v=String(v??'').slice(0,500);o[c]=v}return o}
const tries=new Map();
function send(res,code,obj,type='application/json'){res.writeHead(code,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(type==='application/json'?JSON.stringify(obj):obj)}
function body(req){return new Promise((ok,no)=>{let s='';req.on('data',d=>{s+=d;if(s.length>1e5){no(413);req.destroy()}});req.on('end',()=>{try{ok(s?JSON.parse(s):{})}catch{no(400)}})})}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'};
function seedDemo(u){const y=today(),I=(t,id,o)=>{const k=Object.keys(o);db.prepare(`INSERT INTO ${t}(id,${k})VALUES(?,${k.map(()=>'?')})`).run(id,...k.map(c=>o[c]))};
 I('properties','P-1058',{owner:'Ibrahim Ahmad Hammoud',block:'69',address:'Main St, Block 69',zone:'Residential'});I('properties','P-1112',{owner:'Layla Nasser',block:'41',address:'Orchard Rd, Block 41',zone:'Commercial'});
 [[2015,7000],[2016,6000],[2017,3000],[2018,3000],[2019,2000],[2020,1000]].forEach(([yr,p],i)=>I('fees','f'+(1001+i),{prop:'P-1058',year:yr,rental:50000,sewer:15000,transfer:0,penalty:p,paid:0}));
 I('fees','f1007',{prop:'P-1112',year:2019,rental:40000,sewer:12000,transfer:0,penalty:1500,paid:0});
 [['Karim Saleh','Complaint','Streetlight out on Main St','new'],['Mona Haddad','Request','Birth certificate copy','prog'],['Ali Jaber','Complaint','Garbage not collected','done']].forEach((r,i)=>I('requests','R-'+(1001+i),{citizen:r[0],type:r[1],subject:r[2],date:y,status:r[3]}));
 I('permits','B-1001',{applicant:'Layla Nasser',kind:'Building permit',step:1,status:'pending',date:y});
 I('work_orders','W-1001',{task:'Repair pothole, Orchard Rd',team:'Roads A',status:'open',date:y});
 I('documents','D-1001',{title:'Council decision 14/2026 – road paving',type:'Decision',date:y});audit(u,'Updated','demo data')}
async function api(req,res,url){
 const parts=url.pathname.split('/').slice(2),m=req.method;
 if(m==='POST'&&parts[0]==='login'){const ip=req.socket.remoteAddress,n=tries.get(ip)||{c:0,t:Date.now()};if(Date.now()-n.t>6e4){n.c=0;n.t=Date.now()}
  if(n.c>=8)return send(res,429,{error:'too_many_attempts'});n.c++;tries.set(ip,n);const b=await body(req);
  const u=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(String(b.username||'').toLowerCase());
  if(!u||!check(String(b.password||''),u.pass))return send(res,401,{error:'bad_login'});tries.delete(ip);audit(u,'Login','');
  return send(res,200,{token:issue(u),user:{id:u.id,username:u.username,name:u.name,role:u.role}})}
 const me=auth(req);if(!me)return send(res,401,{error:'auth'});
 if(m==='GET'&&parts[0]==='me')return send(res,200,me);
 if(m==='GET'&&parts[0]==='data'){const o={};for(const t of Object.keys(T))o[t]=db.prepare(`SELECT * FROM ${t}`).all();
  o.receipts=db.prepare('SELECT * FROM receipts ORDER BY ts DESC LIMIT 500').all();o.audit=db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 200').all();return send(res,200,o)}
 if(m==='POST'&&parts[0]==='receipts'){if(!['admin','cashier'].includes(me.role))return send(res,403,{error:'forbidden'});
  const b=await body(req),ids=(b.fees||[]).map(String);if(!ids.length)return send(res,400,{error:'no_fees'});
  db.exec('BEGIN');try{const fs_=ids.map(i=>db.prepare('SELECT * FROM fees WHERE id=? AND paid=0').get(i));if(fs_.some(f=>!f||f.prop!==fs_[0].prop))throw 400;
   const id=nextId('receipts','RC-'),tot=fs_.reduce((a,f)=>a+f.rental+f.sewer+f.transfer+f.penalty,0);
   db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?,?,?)').run(id,Date.now(),today(),fs_[0].prop,fs_.map(f=>f.year).sort().join(', '),tot,me.name);
   ids.forEach(i=>db.prepare('UPDATE fees SET paid=1 WHERE id=?').run(i));audit(me,'Receipt',id);db.exec('COMMIT');return send(res,200,{id,total:tot})}
  catch(e){db.exec('ROLLBACK');return send(res,typeof e==='number'?e:500,{error:'receipt_failed'})}}
 if(parts[0]==='users'){if(me.role!=='admin')return send(res,403,{error:'forbidden'});
  if(m==='GET')return send(res,200,db.prepare('SELECT id,username,name,role,active FROM users').all());
  const b=await body(req);
  if(m==='POST'){if(!/^[a-z0-9._-]{3,30}$/i.test(b.username||'')||!ROLES.includes(b.role)||String(b.password||'').length<8||!b.name)return send(res,400,{error:'invalid'});
   try{db.prepare('INSERT INTO users(username,name,role,pass) VALUES(?,?,?,?)').run(b.username.toLowerCase(),String(b.name).slice(0,80),b.role,hash(b.password))}catch{return send(res,409,{error:'exists'})}
   audit(me,'User added',b.username);return send(res,200,{ok:1})}
  if(m==='PUT'){const id=+parts[1];if(id===me.id&&(b.active===0||(b.role&&b.role!=='admin')))return send(res,400,{error:'self'});
   if(b.role&&!ROLES.includes(b.role))return send(res,400,{error:'invalid'});
   if(b.password){if(String(b.password).length<8)return send(res,400,{error:'invalid'});db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(b.password),id)}
   if(b.role)db.prepare('UPDATE users SET role=? WHERE id=?').run(b.role,id);if('active' in b)db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active?1:0,id);
   audit(me,'User updated',String(id));return send(res,200,{ok:1})}}
 if(m==='GET'&&parts[0]==='backup'){if(me.role!=='admin')return send(res,403,{error:'forbidden'});const f=path.join(DATA,'backup-'+Date.now()+'.db');db.exec(`VACUUM INTO '${f.replace(/'/g,"''")}'`);
  const buf=fs.readFileSync(f);fs.unlinkSync(f);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="municipality-${today()}.db"`});audit(me,'Backup','');return res.end(buf)}
 if(m==='POST'&&parts[0]==='seed'){if(me.role!=='admin')return send(res,403,{error:'forbidden'});if(db.prepare('SELECT COUNT(*) c FROM properties').get().c)return send(res,409,{error:'not_empty'});seedDemo(me);return send(res,200,{ok:1})}
 const cfg=T[parts[0]];if(!cfg)return send(res,404,{error:'not_found'});
 if(m==='GET')return send(res,200,db.prepare(`SELECT * FROM ${parts[0]}`).all());
 if(!cfg.w.includes(me.role)&&!(m==='DELETE'&&me.role==='admin'))return send(res,403,{error:'forbidden'});
 if(m==='POST'){const b=await body(req);let o;try{o=clean(cfg,b,false)}catch{return send(res,400,{error:'invalid'})}
  const first=cfg.cols[0];if(o[first]===undefined||o[first]==='')return send(res,400,{error:'invalid'});
  const id=nextId(parts[0],cfg.p),k=Object.keys(o);db.prepare(`INSERT INTO ${parts[0]}(id,${k})VALUES(?,${k.map(()=>'?')})`).run(id,...k.map(c=>o[c]));
  if(parts[0]!=='fees')audit(me,cfg.k,id);return send(res,200,{id})}
 if(m==='PUT'&&parts[1]){const b=await body(req);let o;try{o=clean(cfg,b,true)}catch{return send(res,400,{error:'invalid'})}const k=Object.keys(o);if(!k.length)return send(res,400,{error:'invalid'});
  db.prepare(`UPDATE ${parts[0]} SET ${k.map(c=>c+'=?')} WHERE id=?`).run(...k.map(c=>o[c]),parts[1]);audit(me,'Updated',parts[1]);return send(res,200,{ok:1})}
 if(m==='DELETE'&&parts[1]){db.prepare(`DELETE FROM ${parts[0]} WHERE id=?`).run(parts[1]);audit(me,'Deleted',parts[1]);return send(res,200,{ok:1})}
 send(res,405,{error:'method'})}
http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://x');
 if(url.pathname.startsWith('/api/'))return await api(req,res,url);
 const f=path.join(__dirname,'public',url.pathname==='/'?'index.html':path.normalize(url.pathname).replace(/^(\.\.[\/\\])+/,''));
 if(!f.startsWith(path.join(__dirname,'public'))||!fs.existsSync(f)||fs.statSync(f).isDirectory())return send(res,404,'Not found','text/plain');
 res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});fs.createReadStream(f).pipe(res)}
 catch(e){send(res,typeof e==='number'?e:500,{error:'server'});if(typeof e!=='number')console.error(e)}}).listen(PORT,()=>{
 if(!db.prepare('SELECT COUNT(*) c FROM users').get().c){const pw=process.env.ADMIN_PASSWORD||crypto.randomBytes(6).toString('hex');
  db.prepare("INSERT INTO users(username,name,role,pass) VALUES('admin','Administrator','admin',?)").run(hash(pw));
  console.log(`\nFirst run: sign in as  admin  /  ${pw}\nChange this password from the Users page.\n`)}
 console.log(`Municipality Management System on http://localhost:${PORT}`)});

