(function(){
  'use strict';
  const limits={sales:{field:'updatedAt',limit:100},stockMovements:{field:'date',limit:100},auditLogs:{field:'ts',limit:100}};
  function automatic(ref,name){
    const rule=limits[name];
    if(!rule) return ref;
    if(typeof ref?.orderBy!=='function') throw new Error('No se pudo preparar la consulta limitada de '+name);
    return ref.orderBy(rule.field,'desc').limit(rule.limit);
  }
  function dayRanges(ref,Timestamp,now=new Date()){
    if(typeof ref?.where!=='function') return [];
    const start=new Date(now);start.setHours(0,0,0,0);
    const end=new Date(start);end.setDate(end.getDate()+1);
    const ranges=[{key:'salesToday',query:ref.where('date','>=',start.toISOString()).where('date','<',end.toISOString())}];
    if(Timestamp?.fromDate) ranges.push({key:'salesTodayTimestamp',query:ref.where('date','>=',Timestamp.fromDate(start)).where('date','<',Timestamp.fromDate(end))});
    return ranges;
  }
  function history(ref,cursor,documentId,customerId=''){
    if(customerId) ref=ref.where('customerId','==',customerId);
    let query=ref.orderBy(documentId).limit(200);
    if(cursor) query=query.startAfter(cursor);
    return query;
  }
  const pages=new Map();
  function pageState(name,customerId=''){
    const key=[firebaseConfig.projectId,activeDbCol,DB.doc,name,customerId].join('|');
    if(!pages.has(key)) pages.set(key,{cursor:null,loaded:0,finished:false,promise:null,error:'',needsPersistence:false});
    return pages.get(key);
  }
  function renderCloudHistoryStatus(){
    const name=document.querySelector('#cloud-history-collection')?.value||'sales',state=pageState(name);
    const status=document.querySelector('#cloud-history-status'),button=document.querySelector('#btn-cloud-history-page');
    if(status) status.textContent=state.promise?'Consultando hasta 200 registros…':state.error||(!state.loaded&&!state.finished?'Sin consultas de archivo en esta sesión.':state.loaded+' registros recibidos en este recorrido.'+(state.finished?' No hay más páginas por ahora.':''));
    if(button) button.disabled=!!state.promise||state.finished||!isCloudAllowed()||!navigator.onLine||cloudQuotaRetryAt>Date.now();
  }
  function resetCloudHistoryPage(){
    const name=document.querySelector('#cloud-history-collection')?.value||'sales',state=pageState(name);
    if(state.promise) return;
    Object.assign(state,{cursor:null,loaded:0,finished:false,error:''});renderCloudHistoryStatus();
  }
  function loadCloudHistoryPage(name=null,customerId=''){
    name=name||document.querySelector('#cloud-history-collection')?.value||'sales';
    if(!['sales','stockMovements','auditLogs'].includes(name)) return Promise.resolve(false);
    const state=pageState(name,customerId);
    if(state.promise) return state.promise;
    if(state.finished) return Promise.resolve({finished:true,loaded:state.loaded});
    if(!isCloudAllowed()||!navigator.onLine){showToast('Conecta Internet y activa Automático para consultar la nube.');return Promise.resolve(false);}
    if(cloudQuotaRetryAt>Date.now()){showToast('La consulta está pausada por cuota de nube. Conserva los datos del equipo.');return Promise.resolve(false);}
    const generation=syncGeneration;
    state.promise=(async()=>{
      await allowInterfacePaint();
      try{
        if(!cloudRouteReady&&!await bootstrapCloudSync(false,false)) return false;
        const field=window.firebase?.firestore?.FieldPath?.documentId?.()||'__name__';
        const snapshot=await history(subcolRef(SUBCOLS[name]),state.cursor,field,customerId).get({source:'server'});
        if(generation!==syncGeneration||!isCloudAllowed()) return false;
        if(snapshot.metadata?.fromCache===true) throw new Error('La nube no confirmó la consulta; se conservó el cursor anterior.');
        if(criticalWriteDepth) throw new Error('Espera a que termine el guardado de caja y vuelve a consultar esta página.');
        const docs=snapshot.docs||[],rows=docs.map(doc=>{const row=doc.data();return {...row,id:row.id||doc.id};});
        if(mergeFromSubcollection(name,rows)) state.needsPersistence=true;
        if(state.needsPersistence){await persistLocalState(true);state.needsPersistence=false;}
        if(generation!==syncGeneration||!isCloudAllowed()) return false;
        if(docs.length) state.cursor=docs[docs.length-1];
        state.loaded+=docs.length;state.finished=docs.length<200;state.error='';
        scheduleRenderAll();return {finished:state.finished,loaded:state.loaded,received:docs.length};
      }catch(error){
        state.error=String(error.message||error);rememberSyncError(state.error);
        if(noteCloudQuota(error,'read')) scheduleCloudReconnect();
        showToast('Consulta incompleta: '+state.error,5000);return false;
      }
    })().finally(()=>{state.promise=null;renderCloudHistoryStatus();scheduleSyncIndicators();});
    renderCloudHistoryStatus();return state.promise;
  }
  window.renderCloudHistoryStatus=renderCloudHistoryStatus;
  window.resetCloudHistoryPage=resetCloudHistoryPage;
  window.loadCloudHistoryPage=loadCloudHistoryPage;
  window.TiendaCloudHistory={pageState};
  window.TiendaCloudReads={automatic,dayRanges,history,limits};
})();
