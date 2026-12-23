const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const {createServer}=require('./server.cjs');const out=path.resolve(__dirname,'../work/test-results');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...require('./browser-options.cjs'),args:['--no-sandbox']});const tests=[],errors=[],external=[];
 const run=async(name,action)=>{
  const context=await browser.newContext({viewport:{width:412,height:915},timezoneId:'America/Bogota',serviceWorkers:'block',acceptDownloads:true});
  await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():(external.push(r.request().url()),r.abort()));
  await context.addInitScript(()=>{localStorage.setItem('tienda_work_mode_v1','local');localStorage.setItem('auth_token','ok');localStorage.setItem('auth_user','liz');});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.dismiss());
  try{await page.goto(origin+'/tienda-smart/');await page.waitForFunction(()=>document.querySelector('#search-inv').dataset.fastSearchBound==='1');await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,0)))));await page.clock.install({time:new Date('2026-12-24T15:00:00Z')});await action(page);tests.push(name);console.log('PASS',name);}finally{await context.close();}
 };
 const seed=page=>page.evaluate(async()=>{
  await POSStorage.settleWrites();POSStorage.cancelScheduled();clearTimeout(mergedStateBackupTimer);
  STATE={products:[{id:'P',name:'Producto de prueba',stock:10,price:2,movements:[]}],customers:[{id:'C',name:'Cliente de prueba',balance:7,deleted:true}],sales:[],auditLogs:[],staff:[],shifts:[],purchases:[],suppliers:[],stockMovements:[],stockClosures:[],syncConflicts:[]};pendingOps=[{id:'KEEP',type:'customer',payload:{id:'C',balance:7},status:'pending'}];ensureStateShape();saveLocalBackup();await persistLocalState(true);
  window.creditSale=(id,total=12.5)=>({id,date:'2026-12-05T18:00:00Z',paymentType:'A_CREDITO',customerId:'C',customerName:'Cliente de prueba',total,items:[{productId:'P',qty:1,unitPrice:total}]});
  window.monthFile=()=>({format:TiendaCreditMonth.FORMAT,projectId:firebaseConfig.projectId,month:'2026-12',sourceCreatedAt:'2026-12-23T12:00:00Z',sourceSha256:'fixture-only',sales:[creditSale('A'),creditSale('B',3)],cancelledSales:[{...creditSale('VOID',2),deleted:true}]});
  window.financeSnapshot=()=>JSON.stringify({state:STATE,ops:pendingOps});
 });
 try{
  await run('mes se calcula en hora Colombia y respeta límites de UTC y Timestamp',async page=>{
   assert.deepEqual(await page.evaluate(()=>['2026-12-01T04:59:59Z','2026-12-01T05:00:00Z','2027-01-01T04:59:59Z','2027-01-01T05:00:00Z',{seconds:Date.parse('2026-12-01T05:00:00Z')/1000}].map(TiendaCreditMonth.monthOf)),['2026-11','2026-12','2026-12','2027-01','2026-12']);
  });
  await run('créditos de cuenta archivada se ven por mes sin reactivar ni alterar saldo o stock',async page=>{
   await seed(page);const before=await page.evaluate(()=>{STATE.sales=[creditSale('A'),{...creditSale('CASH'),paymentType:'EFECTIVO'},{...creditSale('OLD'),date:'2026-11-05T18:00:00Z'}];return financeSnapshot();});await page.evaluate(()=>openCreditMonth());await page.waitForFunction(()=>$('#credit-month-summary').textContent.includes('1 créditos locales'));
   assert((await page.locator('#credit-month-rows').textContent()).includes('Cuenta archivada'));assert.equal(await page.evaluate(()=>financeSnapshot()),before);
   assert.equal(await page.locator('#btn-credit-month').getAttribute('onclick'),'requireStockAccess(openCreditMonth)');
  });
  await run('guardar y recargar rescate conserva evidencia separada de ventas, cuentas y envíos',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const before=financeSnapshot();await TiendaCreditMonth.saveEvidence(monthFile());const e=await TiendaCreditMonth.readEvidence('2026-12');return {unchanged:financeSnapshot()===before,count:e.records.length,financialSales:STATE.sales.length};});assert.deepEqual(result,{unchanged:true,count:3,financialSales:0});
   await page.reload();await page.waitForFunction(()=>document.querySelector('#search-inv').dataset.fastSearchBound==='1');await page.evaluate(()=>openCreditMonth());await page.waitForFunction(()=>$('#credit-month-summary').textContent.includes('2 del respaldo'));
   assert.equal(await page.evaluate(()=>STATE.sales.length),0);assert.equal(await page.evaluate(()=>STATE.customers[0].balance),7);
  });
  await run('anulaciones y cambios locales prevalecen sobre la copia antigua del respaldo',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{const file=monthFile();file.sales.push(creditSale('C'),creditSale('D'));await TiendaCreditMonth.saveEvidence(file);STATE.sales=[{...creditSale('A'),deleted:true},{...creditSale('B'),total:20},{...creditSale('C'),paymentType:'YAPE'},{...creditSale('D'),date:'2027-01-02T18:00:00Z'}];const before=financeSnapshot();const rows=TiendaCreditMonth.recordsForMonth('2026-12',await TiendaCreditMonth.readEvidence('2026-12'));return {unchanged:before===financeSnapshot(),ids:rows.map(r=>r.sale.id).sort(),a:rows.find(r=>r.sale.id==='A').sale.deleted,b:rows.find(r=>r.sale.id==='B').sale.total,conflict:rows.find(r=>r.sale.id==='B').conflict};});assert.deepEqual(result,{unchanged:true,ids:['A','B','VOID'],a:true,b:20,conflict:true});
  });
  await run('archivo de otro proyecto, mes, estado inválido o IDs repetidos se rechaza',async page=>{
   await seed(page);assert.equal(await page.evaluate(async()=>{const bad=[];let x=monthFile();x.projectId='OTHER';bad.push(x);x=monthFile();x.sales[0].date='2026-11-05T18:00:00Z';bad.push(x);x=monthFile();x.sales.push(x.sales[0]);bad.push(x);x=monthFile();x.cancelledSales[0].deleted=false;bad.push(x);x=monthFile();x.sales[0].total='no-numero';bad.push(x);let refused=0;for(const f of bad)try{await TiendaCreditMonth.saveEvidence(f);}catch(_){refused++;}return refused===bad.length&&!await TiendaCreditMonth.readEvidence('2026-12');}),true);
  });
  await run('fallo de escritura no reemplaza evidencia anterior ni presenta copia como guardada',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{await TiendaCreditMonth.saveEvidence(monthFile());const before=JSON.stringify(await TiendaCreditMonth.readEvidence('2026-12')),set=POSStorage.setMeta;POSStorage.setMeta=async()=>{throw new DOMException('Sin espacio','QuotaExceededError');};let failed=false;try{const f=monthFile();f.sales.push(creditSale('NEW'));await TiendaCreditMonth.saveEvidence(f);}catch(_){failed=true;}finally{POSStorage.setMeta=set;}return {failed,same:JSON.stringify(await TiendaCreditMonth.readEvidence('2026-12'))===before,finance:STATE.sales.length};});assert.deepEqual(result,{failed:true,same:true,finance:0});
  });
  await run('reimportar no duplica y un respaldo posterior conserva su anulación como evidencia',async page=>{
   await seed(page);assert.deepEqual(await page.evaluate(async()=>{const f=monthFile();await TiendaCreditMonth.saveEvidence(f);await TiendaCreditMonth.saveEvidence(f);let e=await TiendaCreditMonth.readEvidence('2026-12');const first={records:e.records.length,sources:e.sources.length};f.sourceCreatedAt='2026-12-24T12:00:00Z';f.sourceSha256='fixture-new';f.sales=f.sales.filter(r=>r.id!=='A');f.cancelledSales.push({...creditSale('A'),deleted:true});await TiendaCreditMonth.saveEvidence(f);e=await TiendaCreditMonth.readEvidence('2026-12');return {first,records:e.records.length,cancelled:e.records.find(r=>r.sale.id==='A').sale.deleted,balance:STATE.customers[0].balance};}),{first:{records:3,sources:1},records:3,cancelled:true,balance:7});
  });
  await run('respaldo normal incluye la evidencia y mantiene los movimientos operativos separados',async page=>{
   await seed(page);await page.evaluate(()=>TiendaCreditMonth.saveEvidence(monthFile()));const event=page.waitForEvent('download');await page.evaluate(()=>downloadDataBackup());const file=await event,backup=JSON.parse(fs.readFileSync(await file.path(),'utf8'));assert.equal(backup.state.sales.length,0);assert.equal(backup.meta.creditMonthEvidence.length,1);assert.equal(backup.meta.creditMonthEvidence[0].records.length,3);assert.equal(backup.state.customers[0].balance,7);
  });
  await run('error al leer evidencia no bloquea respaldo normal de datos actuales',async page=>{
   await seed(page);await page.evaluate(()=>{POSStorage.getCreditMonthEvidence=async()=>{throw new Error('Lectura simulada fallida');};});const event=page.waitForEvent('download');await page.evaluate(()=>downloadDataBackup());const file=await event,b=JSON.parse(fs.readFileSync(await file.path(),'utf8'));assert.equal(b.state.customers[0].balance,7);assert.equal(b.pendingOps[0].id,'KEEP');assert(b.meta.creditMonthEvidenceError.includes('fallida'));
  });
  await run('rescate extendido incluye copia mensual y no expone personal o PIN',async page=>{
   await seed(page);const result=await page.evaluate(async()=>{await TiendaCreditMonth.saveEvidence(monthFile());const report=await TiendaCreditRescue.collect({state:{...STATE,staff:[{pin:'SECRET-MONTH'}]},ops:pendingOps,storage:localStorage,openDatabase:()=>POSStorage.open()});return {found:report.indexedDB.meta.some(r=>r.key.startsWith(TiendaCreditMonth.PREFIX)),secret:JSON.stringify(report).includes('SECRET-MONTH')};});assert.deepEqual(result,{found:true,secret:false});
  });
  await run('interfaz revisa archivo antes de guardar y muestra nombres como texto sin ejecutar HTML',async page=>{
   await seed(page);await page.evaluate(()=>openCreditMonth());const file=await page.evaluate(()=>{const f=monthFile();f.sales[0].customerName='<img src=x onerror="window.injected=true">';return JSON.stringify(f);});await page.locator('#credit-month-file').setInputFiles({name:'rescate.json',mimeType:'application/json',buffer:Buffer.from(file)});await page.waitForFunction(()=>!$('#credit-month-save').disabled);
   assert.equal(await page.evaluate(async()=>!!await TiendaCreditMonth.readEvidence('2026-12')),false);await page.locator('#credit-month-save').click();await page.waitForFunction(()=>$('#credit-month-summary').textContent.includes('2 del respaldo'));assert.equal(await page.locator('#modal-credit-month img').count(),0);assert((await page.locator('#credit-month-rows').textContent()).includes('<img'));assert.equal(await page.evaluate(()=>!!window.injected),false);assert.equal(await page.evaluate(()=>STATE.customers[0].deleted),true);
  });
  await run('lector acepta gzip mensual y rechaza archivos grandes antes de leer su contenido',async page=>{
   await seed(page);assert.deepEqual(await page.evaluate(async()=>{const f=monthFile(),blob=await new Response(new Blob([JSON.stringify(f)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();const parsed=await TiendaCreditMonth.parseFile(new File([blob],'rescate.json.gz'));let blocked=false;try{await TiendaCreditMonth.parseFile({size:5000001,stream(){throw new Error('No debería leerse');}});}catch(e){blocked=e.message.includes('respaldo completo');}return {month:parsed.month,count:parsed.sales.length,blocked};}),{month:'2026-12',count:2,blocked:true});
  });
  await run('vista mensual pagina 100 créditos sin perderlos ni cambiar el total del mes',async page=>{
   await seed(page);await page.evaluate(()=>{STATE.sales=Array.from({length:100},(_,i)=>creditSale('PAGE'+i,1));openCreditMonth();});await page.waitForFunction(()=>$('#credit-month-summary').textContent.includes('100 créditos locales'));assert.equal(await page.locator('#credit-month-rows tr').count(),80);await page.locator('#credit-month-next').click();await page.waitForFunction(()=>$('#credit-month-page').textContent.includes('Página 2'));assert.equal(await page.locator('#credit-month-rows tr').count(),20);assert((await page.locator('#credit-month-rows').textContent()).includes('PAGE99'));assert.equal(await page.evaluate(()=>STATE.sales.length),100);
  });
  await run('índice mensual evita recorrer fechas de 35000 ventas pagadas y se actualiza con nuevos créditos',async page=>{
   await seed(page);const result=await page.evaluate(()=>{STATE.sales=[...Array.from({length:35000},(_,i)=>({...creditSale('CASH'+i),paymentType:'EFECTIVO'})),creditSale('A'),creditSale('B')];const fn=Intl.DateTimeFormat.prototype.formatToParts;let calls=0;Intl.DateTimeFormat.prototype.formatToParts=function(...args){calls++;return fn.apply(this,args);};try{const first=TiendaCreditMonth.recordsForMonth('2026-12',null).length,second=TiendaCreditMonth.recordsForMonth('2026-12',null).length;return {first,second,calls};}finally{Intl.DateTimeFormat.prototype.formatToParts=fn;}});assert.equal(result.first,2);assert.equal(result.second,2);assert(result.calls<20);
   await page.evaluate(()=>openCreditMonth());await page.waitForFunction(()=>$('#credit-month-summary').textContent.includes('2 créditos locales'));await page.evaluate(()=>{STATE.sales.push(creditSale('ARRIVAL'));stateRevision++;renderAll();});await page.waitForFunction(()=>$('#credit-month-summary').textContent.includes('3 créditos locales'));
  });
  await run('respuestas de otro mes y metadatos dañados no ocultan registros locales ni fallan la pantalla',async page=>{
   await seed(page);await page.evaluate(()=>{STATE.sales=[creditSale('LOCAL')];const get=POSStorage.getMeta;let first=true;POSStorage.getMeta=key=>{if(first&&key.endsWith('2026-12')){first=false;return new Promise(r=>window.releaseMonth=r);}return get(key);};openCreditMonth();});await page.waitForFunction(()=>typeof releaseMonth==='function');await page.evaluate(async()=>{$('#credit-month-period').value='2027-01';await TiendaCreditMonth.render();releaseMonth(null);});await page.waitForFunction(()=>!$('#credit-month-message').textContent.includes('Revisando'));assert.equal(await page.evaluate(()=>$('#credit-month-period').value),'2027-01');assert(!(await page.locator('#credit-month-rows').textContent()).includes('LOCAL'));
   await page.evaluate(async()=>{POSStorage.getMeta=async()=>({format:TiendaCreditMonth.FORMAT,projectId:firebaseConfig.projectId,month:'2026-12',records:[{}],sources:[]});$('#credit-month-period').value='2026-12';await TiendaCreditMonth.render();});assert((await page.locator('#credit-month-rows').textContent()).includes('LOCAL'));assert((await page.locator('#credit-month-message').textContent()).includes('no es válida'));
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);fs.writeFileSync(path.join(out,'credit-month-results.json'),JSON.stringify({passed:tests.length,tests,errors,externalRequests:external.length},null,2));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
