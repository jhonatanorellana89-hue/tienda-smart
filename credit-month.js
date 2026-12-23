(function(){
  'use strict';
  const FORMAT='TIENDASMART_CREDIT_MONTH_RESCUE_V1',PREFIX='creditMonthEvidenceV1:';
  let sequence=0,fileSequence=0,currentPage=0,currentPageMonth='',preview=null,saveChain=Promise.resolve(),salesCache=null,renderTimer=0;
  const monthFormatter=new Intl.DateTimeFormat('en',{timeZone:'America/Bogota',year:'numeric',month:'2-digit'});
  function monthOf(value){
    const date=typeof saleDateValue==='function'?saleDateValue(value):new Date(value);
    if(!Number.isFinite(date.getTime())) return '';
    const parts=monthFormatter.formatToParts(date);
    return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
  }
  function validMonth(value){return /^20\d\d-(0[1-9]|1[0-2])$/.test(String(value));}
  function key(month){return PREFIX+firebaseConfig.projectId+':'+month;}
  function validate(input){
    if(input?.format!==FORMAT||input.projectId!==firebaseConfig.projectId||!validMonth(input.month)) throw new Error('Selecciona el archivo específico de rescate de créditos del mes para este proyecto.');
    if(!Number.isFinite(new Date(input.sourceCreatedAt).getTime())) throw new Error('El archivo no indica una fecha válida de respaldo.');
    if(!Array.isArray(input.sales)||!Array.isArray(input.cancelledSales||[])) throw new Error('El archivo no contiene las listas de créditos esperadas.');
    const rows=[...input.sales,...(input.cancelledSales||[])];if(rows.length>10000) throw new Error('El archivo supera el tamaño de un rescate mensual.');
    const ids=new Set();
    for(const row of rows){
      if(!row||typeof row.id!=='string'||!row.id.trim()||ids.has(row.id)||monthOf(row.date)!==input.month||String(row.paymentType||row.method||'').toUpperCase()!=='A_CREDITO'||!Number.isFinite(Number(row.total))) throw new Error('Hay créditos repetidos, inválidos o de otro mes. No se guardó el archivo.');
      if(row.deleted!=null&&typeof row.deleted!=='boolean') throw new Error('Estado de anulación inválido.');ids.add(row.id);
    }
    if(input.sales.some(row=>row.deleted)||(input.cancelledSales||[]).some(row=>row.deleted!==true)) throw new Error('Las ventas anuladas deben estar separadas de los créditos conservados.');
    return JSON.parse(JSON.stringify(input));
  }
  async function parseFile(file){
    if(!file||file.size>5000000) throw new Error('Usa el archivo de rescate mensual, no el respaldo completo del negocio.');
    let stream=file.stream();
    if(/\.gz$/i.test(file.name)){
      if(typeof DecompressionStream!=='function') throw new Error('Este navegador necesita la versión JSON sin comprimir.');
      stream=stream.pipeThrough(new DecompressionStream('gzip'));
    }
    const reader=stream.getReader(),chunks=[];let size=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>5000000){await reader.cancel();throw new Error('El archivo descomprimido es demasiado grande para un rescate mensual.');}chunks.push(value);}}
    finally{reader.releaseLock();}
    return validate(JSON.parse(await new Blob(chunks).text()));
  }
  async function readEvidence(month){
    const value=await POSStorage.getMeta(key(month));
    if(!value)return null;
    if(value.format!==FORMAT||value.projectId!==firebaseConfig.projectId||value.month!==month||!Array.isArray(value.records)||!Array.isArray(value.sources)||value.records.some(r=>!r?.sale?.id||monthOf(r.sale.date)!==month)) throw new Error('La copia mensual local no es válida; conserva el archivo original para revisarla.');
    return value;
  }
  function saveEvidence(input){
    const action=saveChain.then(async()=>{
      const source=validate(input),previous=await readEvidence(source.month),records=new Map((previous?.records||[]).map(r=>[r.sale.id,r]));
      for(const sale of [...source.sales,...(source.cancelledSales||[])]){
        const old=records.get(sale.id);
        if(!old||new Date(source.sourceCreatedAt)>=new Date(old.sourceCreatedAt)) records.set(sale.id,{sale,sourceCreatedAt:source.sourceCreatedAt,sourceSha256:source.sourceSha256||''});
      }
      const sources=new Map((previous?.sources||[]).map(s=>[s.sourceSha256||s.sourceCreatedAt,s]));
      sources.set(source.sourceSha256||source.sourceCreatedAt,{sourceCreatedAt:source.sourceCreatedAt,sourceSha256:source.sourceSha256||''});
      const evidence={format:FORMAT,projectId:source.projectId,month:source.month,notice:'Evidencia de respaldo. No cambia ventas, cuentas, saldos ni cola de envíos.',records:[...records.values()],sources:[...sources.values()],savedAt:new Date().toISOString()};
      await POSStorage.setMeta(key(source.month),evidence);return evidence;
    });saveChain=action.catch(()=>{});return action;
  }
  function indexedSales(){
    const rows=STATE.sales||[];
    if(salesCache?.rows===rows&&salesCache.length===rows.length&&salesCache.revision===stateRevision) return salesCache;
    const byId=new Map(),byMonth=new Map();
    for(const row of rows){
      if(!row||typeof row!=='object')continue;
      byId.set(String(row.id),row);
      if(String(row.paymentType||row.method||'').toUpperCase()!=='A_CREDITO') continue;
      const month=monthOf(row.date);if(!month)continue;
      if(!byMonth.has(month))byMonth.set(month,[]);byMonth.get(month).push(String(row.id));
    }
    salesCache={rows,length:rows.length,revision:stateRevision,byId,byMonth};return salesCache;
  }
  function recordsForMonth(month,evidence){
    const index=indexedSales(),result=new Map();
    for(const entry of evidence?.records||[]) result.set(entry.sale.id,{sale:entry.sale,origin:'Respaldo · pendiente de validar',evidence:entry,local:false});
    const ids=new Set([...(index.byMonth.get(month)||[]),...result.keys()]);
    for(const id of ids){
      const row=index.byId.get(id);if(!row)continue;
      const old=result.get(id);result.set(id,{sale:row,origin:'Registro de esta caja',evidence:old?.evidence,local:true,conflict:!!old&&['total','paymentType','date','deleted','customerId'].some(k=>String(row[k]??'')!==String(old.sale[k]??''))});
    }
    return [...result.values()].filter(r=>monthOf(r.sale.date)===month&&String(r.sale.paymentType||r.sale.method||'').toUpperCase()==='A_CREDITO').sort((a,b)=>saleDateValue(b.sale.date)-saleDateValue(a.sale.date));
  }
  function message(text){const target=document.querySelector('#credit-month-message');if(target) target.textContent=text;}
  async function render(){
    const input=document.querySelector('#credit-month-period');if(!input||!validMonth(input.value)) return;
    const token=++sequence,month=input.value;message('Revisando los registros guardados en este equipo…');
    let evidence=null,issue='';try{evidence=await readEvidence(month);}catch(error){issue='No se pudo leer la copia de rescate: '+String(error.message||error);}
    if(token!==sequence||!document.querySelector('#credit-month-period')||input.value!==month) return;
    const rows=recordsForMonth(month,evidence),valid=rows.filter(r=>!r.sale.deleted),cancelled=rows.filter(r=>r.sale.deleted);
    const local=valid.filter(r=>r.local),rescued=valid.filter(r=>!r.local),sum=items=>items.reduce((total,r)=>total+Number(r.sale.total||0),0);
    document.querySelector('#credit-month-summary').textContent=local.length+' créditos locales: S/ '+money(sum(local))+' · '+rescued.length+' del respaldo pendientes de validar: S/ '+money(sum(rescued))+' · '+cancelled.length+' anulados separados.';
    const showCancelled=document.querySelector('#credit-month-cancelled').checked,body=document.querySelector('#credit-month-rows');body.replaceChildren();
    if(currentPageMonth!==month){currentPage=0;currentPageMonth=month;}
    const visible=rows.filter(r=>showCancelled||!r.sale.deleted),pages=Math.max(1,Math.ceil(visible.length/80));currentPage=Math.min(currentPage,pages-1);
    document.querySelector('#credit-month-page').textContent='Página '+(currentPage+1)+' de '+pages+' · '+visible.length+' movimientos';
    document.querySelector('#credit-month-prev').disabled=currentPage===0;document.querySelector('#credit-month-next').disabled=currentPage>=pages-1;
    const customerById=new Map((STATE.customers||[]).map(c=>[String(c.id),c]));
    for(const record of visible.slice(currentPage*80,(currentPage+1)*80)){
      const row=document.createElement('tr'),sale=record.sale,customer=customerById.get(String(sale.customerId));
      const values=[saleDateValue(sale.date).toLocaleString('es-PE',{timeZone:'America/Bogota'}),sale.customerName||sale.customer||customer?.name||'Cliente sin nombre',money(sale.total),record.origin,sale.deleted?'Anulada':record.conflict?'Versiones distintas; revisar':customer?.deleted?'Cuenta archivada; consumo histórico':'Consumo histórico',sale.id];
      for(const value of values){const cell=document.createElement('td');cell.textContent=String(value);row.appendChild(cell);}body.appendChild(row);
    }
    if(!valid.length&&!cancelled.length){const row=document.createElement('tr'),cell=document.createElement('td');cell.colSpan=6;cell.textContent='No hay registros del mes disponibles en esta caja. Esto no confirma que no existan en otra caja, en un respaldo o en la nube.';row.appendChild(cell);body.appendChild(row);}
    message(issue||'Consumos documentados, no deuda pendiente. Los saldos y el stock no se modifican. Las copias de respaldo pueden no incluir todos los movimientos del mes.');
  }
  function scheduleRender(){
    if(renderTimer||!document.querySelector('#modal-credit-month'))return;
    renderTimer=setTimeout(()=>{renderTimer=0;if(document.querySelector('#modal-credit-month'))render();},50);
  }
  function openCreditMonth(){
    let modal=document.querySelector('#modal-credit-month');
    if(!modal){
      modal=document.createElement('div');modal.id='modal-credit-month';modal.className='modal visible';modal.style.zIndex='145';
      modal.innerHTML='<div class="modal-sheet"><div class="flex justify-between items-center mb-3"><h3 class="font-bold">Créditos por mes y rescate</h3><button type="button" id="credit-month-close" class="px-3 py-2 border rounded">Cerrar</button></div><label class="small-muted" for="credit-month-period">Mes de los consumos</label><input id="credit-month-period" type="month" class="input-pro mt-1"><p id="credit-month-summary" class="font-semibold mt-3" role="status"></p><p id="credit-month-message" class="small-muted mt-2" role="status" aria-live="polite"></p><label class="small-muted block mt-2"><input id="credit-month-cancelled" type="checkbox"> Mostrar también ventas anuladas</label><div class="mt-3 border rounded" style="overflow:auto;max-height:42vh"><table style="min-width:760px"><thead><tr><th>Fecha</th><th>Cliente</th><th>Consumo S/</th><th>Fuente</th><th>Estado</th><th>ID venta</th></tr></thead><tbody id="credit-month-rows"></tbody></table></div><div class="flex items-center justify-between gap-2 mt-2"><button type="button" id="credit-month-prev" class="px-3 py-2 border rounded">Anterior</button><span id="credit-month-page" class="small-muted"></span><button type="button" id="credit-month-next" class="px-3 py-2 border rounded">Siguiente</button></div><div class="mt-3 border rounded p-3"><label class="font-semibold" for="credit-month-file">Abrir archivo de rescate mensual</label><p class="small-muted mt-1">Permite consultar los registros conservados en el respaldo. No los suma a la deuda ni reactiva cuentas.</p><input id="credit-month-file" type="file" accept=".json,.json.gz,.gz" class="mt-2"><p id="credit-month-preview" class="small-muted mt-2"></p><button type="button" id="credit-month-save" class="px-3 py-2 border rounded mt-2" disabled>Guardar copia de rescate en este equipo</button></div></div>';
      document.body.appendChild(modal);
      modal.querySelector('#credit-month-period').value=todayYMD().slice(0,7);
      modal.querySelector('#credit-month-close').onclick=()=>{sequence++;fileSequence++;preview=null;salesCache=null;clearTimeout(renderTimer);renderTimer=0;modal.remove();};
      modal.querySelector('#credit-month-period').onchange=()=>{currentPage=0;render();};
      modal.querySelector('#credit-month-prev').onclick=()=>{currentPage=Math.max(0,currentPage-1);render();};
      modal.querySelector('#credit-month-next').onclick=()=>{currentPage++;render();};
      modal.querySelector('#credit-month-cancelled').onchange=()=>{currentPage=0;render();};
      modal.querySelector('#credit-month-file').onchange=async event=>{
        const token=++fileSequence,save=modal.querySelector('#credit-month-save'),status=modal.querySelector('#credit-month-preview');preview=null;save.disabled=true;status.textContent='Revisando archivo…';
        try{const candidate=await parseFile(event.target.files[0]);if(!modal.isConnected||token!==fileSequence)return;preview=candidate;status.textContent=candidate.month+': '+candidate.sales.length+' créditos conservados y '+(candidate.cancelledSales||[]).length+' anulados. Respaldo de '+new Date(candidate.sourceCreatedAt).toLocaleString('es-PE')+'.';save.disabled=false;}
        catch(error){if(modal.isConnected&&token===fileSequence)status.textContent=String(error.message||error);}
      };
      modal.querySelector('#credit-month-save').onclick=async event=>{
        if(!preview)return;const candidate=preview,button=event.currentTarget;preview=null;button.disabled=true;
        try{await saveEvidence(candidate);if(!modal.isConnected)return;modal.querySelector('#credit-month-period').value=candidate.month;currentPage=0;modal.querySelector('#credit-month-preview').textContent='Copia de rescate guardada. No se modificaron cuentas, saldos, stock ni envíos.';await render();}
        catch(error){preview=candidate;button.disabled=false;modal.querySelector('#credit-month-preview').textContent='No se pudo guardar la copia: '+String(error.message||error);}
      };
    }
    render();
  }
  window.openCreditMonth=openCreditMonth;
  window.TiendaCreditMonth={validate,parseFile,saveEvidence,readEvidence,recordsForMonth,monthOf,render,scheduleRender,FORMAT,PREFIX};
})();
