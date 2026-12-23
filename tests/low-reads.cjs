const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const {createServer}=require('./server.cjs');
const out=path.resolve(__dirname,'../work/test-results');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...require('./browser-options.cjs'),args:['--no-sandbox']});const tests=[],errors=[],external=[];let measured;
 const run=async(name,action)=>{
  const context=await browser.newContext({viewport:{width:412,height:915},timezoneId:'America/Bogota',serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():(external.push(r.request().url()),r.abort()));
  await context.addInitScript(()=>{localStorage.setItem('tienda_work_mode_v1','local');localStorage.setItem('auth_token','ok');localStorage.setItem('auth_user','liz');});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.dismiss());
  try{await page.goto(origin+'/tienda-smart/');await page.waitForFunction(()=>document.querySelector('#search-inv').dataset.fastSearchBound==='1');await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,0)))));await action(page,context);tests.push(name);console.log('PASS',name);}finally{await context.close();}
 };
 const setup=page=>page.evaluate(async()=>{
  await POSStorage.settleWrites();POSStorage.cancelScheduled();clearTimeout(mergedStateBackupTimer);stopCloudListeners();localStorage.setItem(WORK_MODE_KEY,'auto');
  const now=Date.now(),start=new Date();start.setHours(0,0,0,0);
  window.TimestampFixture={fromDate:d=>({seconds:Math.floor(d.getTime()/1000),nanoseconds:0})};window.firebase={firestore:{Timestamp:TimestampFixture,FieldPath:{documentId:()=>'__name__'}}};
  const customers=Array.from({length:300},(_,i)=>({id:'C'+i,name:'Cliente '+i,balance:i===0?123.45:0,updatedAt:new Date(now).toISOString()}));
  const archive=Array.from({length:34000},(_,i)=>({id:'H'+String(i).padStart(6,'0'),date:new Date(Date.UTC(2020,0,1)+i*1000).toISOString(),updatedAt:new Date(Date.UTC(2020,0,1)+i*1000).toISOString(),total:1,paymentType:'A_CREDITO',customerId:i<250?'C0':null,items:[]}));
  archive[0].updatedAt=new Date(now+1000).toISOString();
  const today=Array.from({length:1000},(_,i)=>({id:'D'+String(i).padStart(6,'0'),date:i<980?new Date(start.getTime()+(i+1)*1000).toISOString():TimestampFixture.fromDate(new Date(start.getTime()+(i+1)*1000)),updatedAt:new Date(now-i*1000).toISOString(),total:2,paymentType:'EFECTIVO',items:[]}));
  window.remoteData={products:Array.from({length:1500},(_,i)=>({id:'P'+i,name:'Producto '+i,stock:10,price:2,movements:[]})),customers,sales:[...archive,...today],stockMovements:Array.from({length:8000},(_,i)=>({id:'M'+String(i).padStart(6,'0'),date:new Date(Date.UTC(2020,0,1)+i*1000).toISOString(),productId:'P0',qty:1,type:'IN'})),auditLogs:Array.from({length:800},(_,i)=>({id:'A'+i,ts:new Date(Date.UTC(2020,0,1)+i*1000).toISOString(),action:'SYNTHETIC'})),staff:Array.from({length:5},(_,i)=>({id:'STAFF'+i,name:'Personal '+i,username:'user'+i})),shifts:Array.from({length:150},(_,i)=>({id:'SHIFT'+i,status:'CLOSED',openedAt:'2020-01-01T00:00:00Z',openingCash:0})),stockClosures:[],purchases:[],suppliers:[],syncConflicts:Array.from({length:5},(_,i)=>({id:'F'+i,status:'RESOLVED'}))};
  STATE={products:[],customers:[],sales:[],stockMovements:[],auditLogs:[],staff:[],shifts:[],stockClosures:[],purchases:[],suppliers:[],syncConflicts:[]};pendingOps=[];ensureStateShape();saveLocalBackup();await persistLocalState(true);
  window.queryLog=[];window.readLog=[];window.liveQueries=[];window.enableCalls=0;window.disableCalls=0;window.manualGets=0;
  window.originalInitFirebase=initFirebase;ensureFirebaseLoaded=async()=>true;initFirebase=()=>{};resolveDbCollectionName=async()=>{};migrateOldDataToSubcollections=async()=>{};db={enableNetwork:async()=>enableCalls++,disableNetwork:async()=>disableCalls++};cloudRouteReady=true;cloudWritesReady=true;
  const value=(row,field)=>field==='__name__'?row.id:row[field];
  const comparable=v=>v&&typeof v==='object'&&Number.isFinite(v.seconds)?v.seconds*1000:v;
  const sameType=(a,b)=>typeof a===typeof b||(typeof a==='object'&&typeof b==='object');
  window.makeQuery=(name,plan={filters:[],sort:null,count:null,cursor:null})=>({
   where(field,op,v){return makeQuery(name,{...plan,filters:[...plan.filters,{field,op,value:v}]});},
   orderBy(field,dir='asc'){return makeQuery(name,{...plan,sort:{field,dir}});},
   limit(count){return makeQuery(name,{...plan,count});},
   startAfter(cursor){return makeQuery(name,{...plan,cursor});},
   result(){
    let rows=[...(remoteData[name]||[])];
    for(const f of plan.filters)rows=rows.filter(row=>{const a=value(row,f.field),b=f.value;if(!sameType(a,b))return false;const x=comparable(a),y=comparable(b);return f.op==='=='?x===y:f.op==='>='?x>=y:x<y;});
    if(plan.sort){const {field,dir}=plan.sort;rows=rows.filter(r=>value(r,field)!==undefined);rows.sort((a,b)=>{let x=value(a,field),y=value(b,field);const typeX=typeof x==='object'?2:1,typeY=typeof y==='object'?2:1;const compare=typeX-typeY||(comparable(x)>comparable(y)?1:comparable(x)<comparable(y)?-1:0);return dir==='desc'?-compare:compare;});}
    if(plan.cursor){const index=rows.findIndex(r=>r.id===plan.cursor.id);rows=rows.slice(index+1);}
    if(plan.count!==null)rows=rows.slice(0,plan.count);
    return rows.map(row=>({id:row.id,data:()=>structuredClone(row)}));
   },
   onSnapshot(options,next,error){const q={name,plan,next,error,active:true};queryLog.push({name,plan});liveQueries.push(q);const docs=this.result();readLog.push({kind:'listener',name,count:docs.length});queueMicrotask(()=>{if(q.active)next({metadata:{fromCache:false},docs,docChanges:()=>docs.map(doc=>({type:'added',doc}))});});return ()=>q.active=false;},
   async get(){manualGets++;if(window.failReadsFor===name)throw Object.assign(new Error('Quota exceeded.'),{code:'resource-exhausted'});const docs=this.result();readLog.push({kind:'get',name,count:docs.length});if(window.holdHistory)await new Promise(r=>window.releaseHistory=r);return {docs,metadata:{fromCache:false}};}
  });
  subcolRef=name=>makeQuery(name);window.runSync=async()=>{await startFirestoreSync();await prepareCloudData();};
 });
 const ready=page=>page.waitForFunction(()=>getSyncSummary().ready);
 try{
  await run('inicio consulta día completo, cambios y tablas acotadas sin descargar 35000 ventas',async page=>{
   await setup(page);await page.evaluate(()=>runSync());await ready(page);
   const r=await page.evaluate(()=>({reads:readLog.reduce((n,r)=>n+r.count,0),queries:queryLog.length,today:STATE.sales.filter(s=>isSameLocalDay(s.date)).length,sales:STATE.sales.length,oldEdit:STATE.sales.some(s=>s.id==='H000000'),customers:STATE.customers.length,balance:findCustomerById('C0').balance,gets:manualGets,big:queryLog.filter(q=>['sales','stockMovements','auditLogs'].includes(q.name)).map(q=>({name:q.name,count:q.plan.count,filters:q.plan.filters.length}))}));
   assert.equal(r.today,1000);assert.equal(r.sales,1001);assert.equal(r.oldEdit,true);assert.equal(r.customers,300);assert.equal(r.balance,123.45);assert.equal(r.gets,0);assert(r.big.every(q=>q.count!==null||q.filters===2));assert(r.reads<4000);assert.equal(r.queries,14);
   measured={syntheticSales:35000,syntheticStockMovements:8000,baselineInitialDocuments:45840,newInitialDocuments:r.reads,automaticQueries:r.queries,todayIncluded:r.today};
  });
  await run('volver a foco veinte veces no reinicia red, crea listeners ni repite lecturas',async page=>{
   await setup(page);await page.clock.install();await page.evaluate(()=>runSync());await page.clock.runFor(100);await ready(page);
   const before=await page.evaluate(()=>({reads:readLog.reduce((n,r)=>n+r.count,0),queries:queryLog.length}));
   for(let i=0;i<20;i++){await page.clock.runFor(1600);await page.evaluate(()=>resumeCloudConnection());}
   assert.deepEqual(await page.evaluate(()=>({reads:readLog.reduce((n,r)=>n+r.count,0),queries:queryLog.length,enables:enableCalls,disables:disableCalls})),{...before,enables:0,disables:0});
  });
  await run('cache local conserva toda la historia cuando filas salen de consultas limitadas',async page=>{
   await setup(page);await page.evaluate(()=>{STATE.sales=structuredClone(remoteData.sales);ensureStateShape();});await page.evaluate(()=>runSync());await ready(page);
   assert.equal(await page.evaluate(()=>STATE.sales.length),35000);
   await page.evaluate(()=>{for(const q of liveQueries.filter(q=>q.name==='sales'))q.next({metadata:{fromCache:false},docChanges:()=>[{type:'removed',doc:{id:'H000001',data:()=>({id:'H000001'})}}]});});
   assert.equal(await page.evaluate(()=>STATE.sales.some(s=>s.id==='H000001')),true);
  });
  await run('archivo se consulta sólo al pulsar, en páginas de 200 y sin duplicar doble petición',async page=>{
   await setup(page);await page.evaluate(()=>runSync());await ready(page);const snapshot=await page.evaluate(()=>JSON.stringify(STATE.customers));
   await page.evaluate(()=>{holdHistory=true;window.firstPage=loadCloudHistoryPage('sales');window.secondPage=loadCloudHistoryPage('sales');});await page.waitForFunction(()=>typeof releaseHistory==='function');
   assert.equal(await page.evaluate(()=>manualGets),1);assert.equal(await page.evaluate(()=>firstPage===secondPage),true);
   await page.evaluate(async()=>{holdHistory=false;releaseHistory();await firstPage;await loadCloudHistoryPage('sales');});
   assert.deepEqual(await page.evaluate(()=>({gets:manualGets,pages:TiendaCloudHistory.pageState('sales').loaded,cursor:TiendaCloudHistory.pageState('sales').cursor.id,customers:JSON.stringify(STATE.customers)})),{gets:2,pages:400,cursor:'D000399',customers:snapshot});
  });
  await run('un fallo de guardado no avanza cursor ni da por guardada la página al reintentar',async page=>{
   await setup(page);await page.evaluate(()=>runSync());await ready(page);
   const result=await page.evaluate(async()=>{const save=persistLocalState;let attempts=0;persistLocalState=async(...args)=>{attempts++;throw new Error('Disco lleno simulado');};const first=await loadCloudHistoryPage('sales','C0');const cursor=TiendaCloudHistory.pageState('sales','C0').cursor;persistLocalState=async(...args)=>{attempts++;return save(...args);};const second=await loadCloudHistoryPage('sales','C0');persistLocalState=save;const local=await POSStorage.loadState();return {first,cursor,second:!!second,attempts,durable:local.sales.some(s=>s.id==='H000199')};});
   assert.deepEqual(result,{first:false,cursor:null,second:true,attempts:2,durable:true});
  });
  await run('cambio a modo local durante consulta ignora resultado tardío y conserva cursor',async page=>{
   await setup(page);await page.evaluate(()=>runSync());await ready(page);
   await page.evaluate(()=>{holdHistory=true;window.delayed=loadCloudHistoryPage('sales','C0');});await page.waitForFunction(()=>typeof releaseHistory==='function');
   assert.deepEqual(await page.evaluate(async()=>{await setWorkMode('local');releaseHistory();await delayed;return {cursor:TiendaCloudHistory.pageState('sales','C0').cursor,late:STATE.sales.some(s=>s.id==='H000199')};}),{cursor:null,late:false});
  });
  await run('consulta de cliente filtra por ID, preserva saldo y no inventa abonos',async page=>{
   await setup(page);await page.evaluate(()=>runSync());await ready(page);await page.evaluate(async()=>{await loadCloudHistoryPage('sales','C0');openCustomerDebtDetail('C0');});
   assert.equal(await page.evaluate(()=>findCustomerById('C0').balance),123.45);assert.equal(await page.locator('#customer-receipt-text').textContent().then(t=>t.includes('no verificados')),true);
   assert.equal(await page.evaluate(()=>readLog.filter(r=>r.kind==='get').every(r=>r.count<=200)),true);
  });
  await run('cuota persiste al recargar y no se levanta por una respuesta ajena',async page=>{
   await setup(page);await page.evaluate(()=>{noteCloudQuota({code:'resource-exhausted'});noteCloudResponse();});await page.reload();await page.waitForFunction(()=>document.querySelector('#search-inv').dataset.fastSearchBound==='1');
   assert.deepEqual(await page.evaluate(async()=>{let calls=0;ensureFirebaseLoaded=async()=>{calls++;return true;};const result=await bootstrapCloudSync();return {paused:cloudQuotaRetryAt>Date.now(),calls,result};}),{paused:true,calls:0,result:false});
  });
  await run('cuota de otro proyecto y pausa corrupta no se aplican a esta caja',async page=>{
   assert.deepEqual(await page.evaluate(()=>{localStorage.setItem(CLOUD_QUOTA_KEY,JSON.stringify({projectId:'OTHER',primary:DB.col,doc:DB.doc,until:Date.now()+300000}));const other=rememberedQuotaPause();localStorage.setItem(CLOUD_QUOTA_KEY,JSON.stringify({projectId:firebaseConfig.projectId,primary:DB.col,doc:DB.doc,until:Date.now()+86400000*10}));return {other,corrupt:rememberedQuotaPause()};}),{other:0,corrupt:0});
  });
  await run('medianoche renueva sólo consultas del día y conserva las demás suscripciones',async page=>{
   await page.clock.install({time:new Date('2026-12-24T04:59:50Z')});await setup(page);await page.evaluate(()=>runSync());await page.clock.runFor(100);await ready(page);
   const before=await page.evaluate(()=>queryLog.length);await page.clock.fastForward(11000);await page.clock.runFor(200);
   assert.deepEqual(await page.evaluate(()=>({added:queryLog.length-14,active:liveQueries.filter(q=>q.active).length,day:salesDayKey})),{added:2,active:14,day:'2026-12-24'});assert.equal(before,14);
  });
  await run('cuota de lectura permite enviar un crédito durable cuando Firebase acepta escrituras',async page=>{
   await setup(page);await page.evaluate(()=>runSync());await ready(page);
   const result=await page.evaluate(async()=>{let writes=0;const reads=readLog.length;noteCloudQuota({code:'resource-exhausted'},'read');const customer=findCustomerById('C0');customer.balance=124.45;saveLocalBackup();pendingOps=[{id:'WRITE-ONLY',type:'customer',payload:{id:customer.id,name:customer.name,balance:customer.balance},status:'pending'}];executePendingOperation=async()=>{writes++;return true;};await processPendingOps();return {writes,queue:pendingOps.length,readPaused:cloudQuotaRetryAt>Date.now(),writePaused:cloudWriteQuotaRetryAt>Date.now(),extraReads:readLog.length-reads,balance:(await POSStorage.loadState()).customers.find(c=>c.id==='C0').balance,receipt:syncReceipts[0].id};});
   assert.deepEqual(result,{writes:1,queue:0,readPaused:true,writePaused:false,extraReads:0,balance:124.45,receipt:'WRITE-ONLY'});
  });
  await run('reanuda escrituras tras recarga con ruta verificada sin abrir lecturas ni adivinar destino',async page=>{
   const result=await page.evaluate(async()=>{localStorage.setItem(WORK_MODE_KEY,'auto');db=null;cloudRouteReady=false;cloudWritesReady=false;localStorage.setItem(CLOUD_ROUTE_KEY,JSON.stringify({projectId:firebaseConfig.projectId,col:DB.col,doc:DB.doc,legacyDoc:DB.legacyDoc,primary:DB.col,fallback:DB.colFallback,migrationVerified:true}));noteCloudQuota({code:'resource-exhausted'},'read');pendingOps=[{id:'KNOWN',type:'customer',payload:{id:'C0',balance:124.45},status:'pending'}];let sdk=0,reads=0,writes=0;ensureFirebaseLoaded=async()=>{sdk++;return true;};initFirebase=()=>{db={};};resolveDbCollectionName=async()=>reads++;subcolRef=()=>{reads++;throw new Error('Lectura no esperada');};executePendingOperation=async()=>{writes++;return true;};await processPendingOps();return {sdk,reads,writes,queue:pendingOps.length,route:activeDbCol};});
   assert.deepEqual(result,{sdk:1,reads:0,writes:1,queue:0,route:'MODO DE PREODUCCIÓN'});
  });
  await run('sin ruta verificada no inicia escrituras a otro proyecto durante cuota de lectura',async page=>{
   const result=await page.evaluate(async()=>{localStorage.setItem(WORK_MODE_KEY,'auto');db=null;cloudRouteReady=false;cloudWritesReady=false;localStorage.setItem(CLOUD_ROUTE_KEY,JSON.stringify({projectId:'OTHER',migrationVerified:true}));noteCloudQuota({code:'resource-exhausted'},'read');pendingOps=[{id:'KEPT',type:'customer',payload:{id:'C0',balance:124.45},status:'pending'}];await persistLocalState(true);let sdk=0,writes=0;ensureFirebaseLoaded=async()=>{sdk++;return true;};executePendingOperation=async()=>{writes++;return true;};await processPendingOps();return {sdk,writes,queue:pendingOps.length,durable:(await POSStorage.loadPendingOps()).length};});
   assert.deepEqual(result,{sdk:0,writes:0,queue:1,durable:1});
  });
  await run('cuota de escritura se conserva por separado y no bloquea las consultas',async page=>{
   await setup(page);await page.evaluate(()=>noteCloudQuota({code:'resource-exhausted'},'write'));await page.evaluate(()=>runSync());await ready(page);
   const result=await page.evaluate(async()=>{let writes=0;pendingOps=[{id:'WRITE-PAUSED',type:'customer',payload:{id:'C0',balance:124.45},status:'pending'}];executePendingOperation=async()=>{writes++;return true;};await processPendingOps();return {reads:readLog.reduce((n,r)=>n+r.count,0)>0,writes,queue:pendingOps.length,readPause:rememberedQuotaPause(),writePause:rememberedQuotaPause('writeUntil')>Date.now()};});
   assert.deepEqual(result,{reads:true,writes:0,queue:1,readPause:0,writePause:true});
  });
  await run('actualización manual acotada registra cuota de lectura sin pausar escrituras',async page=>{
   await setup(page);const r=await page.evaluate(async()=>{failReadsFor='sales';let rejected=false;try{await fetchSubcollectionDocs('sales');}catch(_){rejected=true;}return {rejected,readPause:cloudQuotaRetryAt>Date.now(),writePause:cloudWriteQuotaRetryAt>Date.now(),gets:manualGets};});assert.deepEqual(r,{rejected:true,readPause:true,writePause:false,gets:1});
  });
  await run('SDK termina de habilitar cache entre pestañas antes de iniciar consultas',async page=>{
   await setup(page);const result=await page.evaluate(async()=>{const actual=originalInitFirebase;let options;db=null;window.firebase={apps:[],initializeApp(){this.apps.push({});},firestore:()=>({settings(){},enablePersistence(value){options=value;return new Promise(r=>window.finishCache=r);}})};window.initFirebase=actual;window.boot=bootstrapCloudSync();await new Promise(r=>setTimeout(r,0));const before=queryLog.length;finishCache();await boot;return {before,after:queryLog.length,options,mode:firestoreCacheMode};});
   assert.equal(result.before,0);assert.equal(result.after,13);assert.deepEqual(result.options,{synchronizeTabs:true});assert.equal(result.mode,'persistent');
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);fs.writeFileSync(path.join(out,'low-reads-results.json'),JSON.stringify({passed:tests.length,tests,measurement:measured,errors,externalRequests:external.length},null,2));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
