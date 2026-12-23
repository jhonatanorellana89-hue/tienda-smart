(function(){
  'use strict';
  const blockedKeys=new Set(['staff','auth_token','auth_user','password','passwd','pin','pinhash','token','accesstoken','refreshtoken','apikey','credentials']);
  function clean(value){
    if(typeof value==='string'&&/^[\s]*[\[{]/.test(value)){
      try{const parsed=JSON.parse(value);if(parsed&&typeof parsed==='object') return JSON.stringify(clean(parsed));}catch(_){}
    }
    if(Array.isArray(value)) return value.map(clean);
    if(value&&typeof value==='object'){
      if(value instanceof Date) return value.toISOString();
      const out={};for(const [key,item] of Object.entries(value)){
        if(!blockedKeys.has(key.toLowerCase())) out[key]=clean(item);
      }return out;
    }return value;
  }
  function financialState(state){
    const out={};for(const name of ['customers','clientes','sales','ventas','auditLogs']) if(state?.[name]) out[name]=clean(state[name]);
    if(Array.isArray(state?.products)) out.products=state.products.map(row=>({id:row.id,name:row.name}));
    return out;
  }
  function hasEvidence(value,depth=0){
    if(!value||typeof value!=='object'||depth>4) return false;
    if(['customers','clientes','sales','ventas','pendingOps','ops'].some(key=>value[key]&&typeof value[key]==='object')) return true;
    return ['state','data','MAGALY','value'].some(key=>hasEvidence(value[key],depth+1));
  }
  function isQuotaError(error){
    const text=typeof error==='string'?error:String(error?.code||'')+' '+String(error?.message||'');
    return /resource[-_]exhausted|quota\s+(?:exceeded|exhausted)|cuota\s+(?:excedida|agotada)/i.test(text)||Number(error?.code)===429;
  }
  function readStore(db,name){
    return new Promise((resolve,reject)=>{
      let tx;try{tx=db.transaction(name,'readonly');const request=tx.objectStore(name).getAll();let rows;
        request.onsuccess=()=>{rows=request.result;};tx.oncomplete=()=>resolve(rows||[]);
        tx.onerror=tx.onabort=()=>reject(tx.error||new Error('Lectura interrumpida de '+name));
      }catch(error){reject(error);}
    });
  }
  function safeOperations(rows){
    return clean((rows||[]).filter(op=>op?.type!=='staff'));
  }
  async function collect({state,ops,storage,openDatabase,diagnostics={}}){
    const report={format:'TIENDASMART_CREDIT_RESCUE_V1',createdAt:new Date().toISOString(),readOnly:true,notForImport:true,
      notice:'Fuentes conservadas por separado. No sumar saldos ni reconstruir deuda sin comprobar abonos e identidad.',
      memory:{state:financialState(state),pendingOps:safeOperations(ops)},localStorage:[],indexedDB:{},diagnostics:clean(diagnostics),errors:[]};
    try{
      for(let i=0;i<storage.length;i++){
        const key=storage.key(i);if(!key||/^auth|token|password|pin/i.test(key)) continue;
        try{
          const raw=storage.getItem(key);let value;try{value=JSON.parse(raw);}catch(_){continue;}
          if(hasEvidence(value)||key==='tienda_pending_ops_v1') report.localStorage.push({key,value:key==='tienda_pending_ops_v1'?safeOperations(value):clean(value)});
        }catch(error){report.errors.push({source:'localStorage:'+key,message:String(error.message||error)});}
      }
    }catch(error){report.errors.push({source:'localStorage',message:String(error.message||error)});}
    try{
      const db=await openDatabase();
      const names=['customers','sales','auditLogs','pendingOps','snapshots','meta'].filter(name=>db.objectStoreNames.contains(name));
      // Cada almacén se lee sin escrituras. Una lectura fallida no descarta las demás fuentes.
      for(const name of names){
        try{
          const rows=await readStore(db,name);
          report.indexedDB[name]=name==='pendingOps'?safeOperations(rows):clean(name==='meta'?rows.filter(row=>['syncReceiptLogV1','lastLocalSaleV1','queueAuthoritativeV1','incrementalOrderHeadsV1'].includes(row.key)||String(row.key||'').startsWith('creditMonthEvidenceV1:')):rows);
        }catch(error){report.errors.push({source:'IndexedDB:'+name,message:String(error.message||error)});}
      }
    }catch(error){report.errors.push({source:'IndexedDB',message:String(error.message||error)});}
    report.completedAt=new Date().toISOString();report.complete=report.errors.length===0;
    return report;
  }
  async function encode(report){
    const blob=new Blob([JSON.stringify(report)],{type:'application/json'});
    if(typeof CompressionStream==='function'){
      try{
        const compressed=await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
        return {blob:compressed,extension:'.json.gz'};
      }catch(_){/* El JSON original sigue disponible si falla la compresión. */}
    }
    return {blob,extension:'.json'};
  }
  window.TiendaCreditRescue={collect,encode,isQuotaError};
})();
