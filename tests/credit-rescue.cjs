const fs=require('fs'),path=require('path'),assert=require('assert/strict'),zlib=require('zlib'),{chromium}=require('playwright');
const {createServer}=require('./server.cjs');
const out=path.resolve(__dirname,'../work/test-results');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...require('./browser-options.cjs'),args:['--no-sandbox']});const tests=[],errors=[],external=[];
 const run=async(name,action)=>{
  const context=await browser.newContext({viewport:{width:412,height:915},serviceWorkers:'block',acceptDownloads:true});
  await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():(external.push(r.request().url()),r.abort()));
  await context.addInitScript(()=>{localStorage.setItem('tienda_work_mode_v1','local');localStorage.setItem('auth_token','ok');localStorage.setItem('auth_user','liz');});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.dismiss());
  try{await page.goto(origin+'/tienda-smart/');await page.waitForFunction(()=>document.querySelector('#search-inv').dataset.fastSearchBound==='1');await action(page);tests.push(name);console.log('PASS',name);}finally{await context.close();}
 };
 const seed=page=>page.evaluate(async()=>{
  await POSStorage.settleWrites();POSStorage.cancelScheduled();clearTimeout(mergedStateBackupTimer);
  STATE={products:[{id:'P',name:'Café',stock:10,price:2,movements:[]}],sales:[{id:'V',date:new Date().toISOString(),paymentType:'A_CREDITO',customerId:'C',total:200,items:[]}],customers:[{id:'C',name:'Cliente de prueba',balance:271}],auditLogs:[],staff:[{id:'STAFF',pin:'SECRET-DO-NOT-EXPORT'}]};pendingOps=[];ensureStateShape();saveLocalBackup();await persistLocalState(true);
  const db=await POSStorage.open();const tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').put({key:'current',value:{customers:[{id:'C',name:'Cliente de prueba',balance:333}],staff:[{pin:'SECRET-DO-NOT-EXPORT'}]}});await new Promise((r,j)=>{tx.oncomplete=r;tx.onerror=j;});
  STATE.customers[0].balance=71;
  localStorage.setItem('tienda_local_backup_v1_prev',JSON.stringify({customers:[{id:'C',balance:410}],staff:[{pin:'SECRET-DO-NOT-EXPORT'}]}));
  localStorage.setItem('auth_token','SECRET-DO-NOT-EXPORT');
  window.collectTest=()=>TiendaCreditRescue.collect({state:STATE,ops:[{id:'PAY',type:'customer',payload:{id:'C',balance:271}},{id:'PERSON',type:'staff',payload:{pin:'SECRET-DO-NOT-EXPORT'}}],storage:localStorage,openDatabase:()=>POSStorage.open()});
 });
 try{
  await run('rescata memoria, base actual, instantánea y respaldo anterior sin elegir ni cambiar saldos',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const before=JSON.stringify(await POSStorage.loadState()),report=await collectTest(),after=JSON.stringify(await POSStorage.loadState());return {ram:report.memory.state.customers[0].balance,idb:report.indexedDB.customers.find(c=>c.id==='C').balance,archive:report.indexedDB.snapshots[0].value.customers[0].balance,previous:report.localStorage.find(r=>r.key==='tienda_local_backup_v1_prev').value.customers[0].balance,unchanged:before===after,complete:report.complete,notForImport:report.notForImport};});
   assert.deepEqual(result,{ram:71,idb:271,archive:333,previous:410,unchanged:true,complete:true,notForImport:true});
  });
  await run('exportación comprimida recupera el mismo JSON y excluye PIN, personal y sesión',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const report=await collectTest(),encoded=await TiendaCreditRescue.encode(report);const decoded=JSON.parse(await new Response(encoded.blob.stream().pipeThrough(new DecompressionStream('gzip'))).text());return {same:JSON.stringify(report)===JSON.stringify(decoded),extension:encoded.extension,containsSecret:JSON.stringify(decoded).includes('SECRET-DO-NOT-EXPORT'),queue:decoded.memory.pendingOps.map(op=>op.id),keys:decoded.localStorage.map(r=>r.key)};});
   assert.equal(result.same,true);assert.equal(result.extension,'.json.gz');assert.equal(result.containsSecret,false);assert.deepEqual(result.queue,['PAY']);assert(!result.keys.includes('auth_token'));
  });
  await run('la instantánea antigua serializada conserva importes y excluye credenciales internas',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const db=await POSStorage.open(),tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').put({key:'current',value:JSON.stringify({customers:[{id:'C',balance:555}],staff:[{pin:'SECRET-DO-NOT-EXPORT'}]})});await new Promise((r,j)=>{tx.oncomplete=r;tx.onerror=j;});const report=await collectTest();return {balance:JSON.parse(report.indexedDB.snapshots[0].value).customers[0].balance,secret:JSON.stringify(report).includes('SECRET-DO-NOT-EXPORT')};});assert.deepEqual(result,{balance:555,secret:false});
  });
  await run('si falla compresión conserva un JSON descargable completo',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const original=window.CompressionStream;window.CompressionStream=class{constructor(){throw new Error('Compresión no disponible');}};try{const report=await collectTest(),encoded=await TiendaCreditRescue.encode(report);return {extension:encoded.extension,same:JSON.stringify(report)===await encoded.blob.text()};}finally{window.CompressionStream=original;}});assert.deepEqual(result,{extension:'.json',same:true});
  });
  await run('una lectura fallida conserva las demás fuentes y se declara parcial',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const real=await POSStorage.open(),proxy={objectStoreNames:real.objectStoreNames,transaction(name,mode){if(name==='sales')throw new Error('Lectura simulada fallida');return real.transaction(name,mode);}};const report=await TiendaCreditRescue.collect({state:STATE,ops:[],storage:localStorage,openDatabase:async()=>proxy});return {complete:report.complete,ram:report.memory.state.sales.length,customers:report.indexedDB.customers.length,snapshots:report.indexedDB.snapshots.length,errors:report.errors};});
   assert.equal(result.complete,false);assert.equal(result.ram,1);assert.equal(result.customers,1);assert.equal(result.snapshots,1);assert.equal(result.errors[0].source,'IndexedDB:sales');
  });
  await run('almacenamiento inaccesible conserva memoria y señala las dos fuentes fallidas',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const report=await TiendaCreditRescue.collect({state:STATE,ops:[],storage:{get length(){throw new Error('Bloqueado');}},openDatabase:async()=>{throw new Error('Base bloqueada');}});return {balance:report.memory.state.customers[0].balance,complete:report.complete,sources:report.errors.map(e=>e.source)};});
   assert.deepEqual(result,{balance:71,complete:false,sources:['localStorage','IndexedDB']});
  });
  await run('rescate desde el botón descarga gzip sin escrituras y evita doble ejecución',async page=>{
   await seed(page);await page.evaluate(()=>{openSyncCenter();window.requireStockAccess=callback=>callback();window.rescueCollectCount=0;const collect=TiendaCreditRescue.collect;TiendaCreditRescue.collect=async options=>{rescueCollectCount++;await new Promise(resolve=>window.releaseRescue=resolve);return collect(options);};});const download=page.waitForEvent('download');await page.locator('#btn-credit-rescue').click();await page.waitForFunction(()=>typeof releaseRescue==='function');await page.evaluate(async()=>{await downloadCreditRescue();releaseRescue();});const file=await download;const buffer=fs.readFileSync(await file.path()),report=JSON.parse(zlib.gunzipSync(buffer));assert.equal(report.format,'TIENDASMART_CREDIT_RESCUE_V1');assert.equal(report.indexedDB.customers[0].balance,271);assert.equal(report.memory.state.customers[0].balance,71);assert(file.suggestedFilename().endsWith('.json.gz'));await page.waitForFunction(()=>!creditRescueInProgress);assert.equal(await page.evaluate(()=>(STATE.customers[0].balance)),71);assert.equal(await page.evaluate(()=>rescueCollectCount),1);
  });
  await run('el botón conserva el control de acceso mediante PIN',async page=>{
   assert.equal(await page.locator('#btn-credit-rescue').getAttribute('onclick'),'requireStockAccess(downloadCreditRescue)');
   assert.equal(await page.evaluate(()=>{let invoked=false;window.downloadCreditRescue=()=>invoked=true;window.requireStockAccess=()=>{};$('#btn-credit-rescue').click();return invoked;}),false);
  });
  await run('cuota excedida se distingue de una conexión lenta y conserva la cola',async page=>{
   const result=await page.evaluate(()=>{localStorage.setItem(WORK_MODE_KEY,'auto');cloudOn=true;cloudWritesReady=true;cloudConnectionError='Quota exceeded.';noteCloudQuota({code:'resource-exhausted',message:'Quota exceeded.'},'read');pendingOps=[{id:'Q',type:'customer',payload:{id:'C',balance:271},status:'pending'}];const summary=getSyncSummary();return {label:summary.label,detail:summary.detail,queue:pendingOps.length,cooldown:cloudQuotaRetryAt-Date.now()};});assert.equal(result.label,'Cuota de nube agotada');assert(result.detail.includes('desactualizados'));assert.equal(result.queue,1);assert(result.cooldown>=299000);
  });
  await run('durante la pausa por cuota no envía créditos nuevos ni reinicia el transporte',async page=>{
   const result=await page.evaluate(async()=>{localStorage.setItem(WORK_MODE_KEY,'auto');let writes=0,connections=0;db={enableNetwork(){connections++;}};cloudRouteReady=true;cloudWritesReady=true;executePendingOperation=async()=>{writes++;};pendingOps=[{id:'Q',type:'customer',payload:{id:'C',balance:271},status:'pending'}];noteCloudQuota({code:429});await processPendingOps();await resumeCloudConnection(true);return {writes,connections,queue:pendingOps.length};});assert.deepEqual(result,{writes:0,connections:0,queue:1});
  });
  await run('un envío rechazado por cuota mantiene el crédito durable y programa al menos cinco minutos',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{localStorage.setItem(WORK_MODE_KEY,'auto');db={};cloudRouteReady=true;cloudWritesReady=true;let calls=0;executePendingOperation=async()=>{calls++;throw Object.assign(new Error('Quota exceeded.'),{code:'resource-exhausted'});};pendingOps=[{id:'QUOTA',type:'customer',payload:{id:'C',balance:271},status:'pending'}];await processPendingOps();const first=pendingOps[0],saved=await POSStorage.loadPendingOps();await processPendingOps();return {calls,kept:pendingOps.length,saved:saved.some(op=>op.id==='QUOTA'&&op.payload.balance===271),status:first.status,wait:new Date(first.nextAttemptAt).getTime()-Date.now()};});assert.equal(result.calls,1);assert.equal(result.kept,1);assert.equal(result.saved,true);assert.equal(result.status,'error');assert(result.wait>=298000);
  });
  await run('una respuesta ajena no levanta antes de tiempo la pausa por cuota',async page=>{
   assert.deepEqual(await page.evaluate(()=>{pendingOps=[{id:'Q',type:'customer',payload:{id:'C',balance:271}}];noteCloudQuota({message:'Quota exceeded.'});noteCloudResponse();return {paused:cloudQuotaRetryAt>Date.now(),queue:pendingOps.length};}),{paused:true,queue:1});
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);fs.writeFileSync(path.join(out,'credit-rescue-results.json'),JSON.stringify({passed:tests.length,tests,errors,externalRequests:external.length},null,2));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
