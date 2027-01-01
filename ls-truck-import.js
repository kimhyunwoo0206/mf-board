'use strict';
// 쿠팡 LS의 Truck Order Tracking·Truck Order 엑셀(또는 그 표를 복사한 글)을 읽어 팀즈 전달문 칸에 맞춥니다.
// 파일은 브라우저 안에서만 읽고 어디에도 올리지 않습니다.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./teams-message'));else root.MfLsTruck=factory(root.MfTeams);})(typeof globalThis!=='undefined'?globalThis:this,function(Teams){
  const s=v=>String(v??'').trim();
  const unxml=v=>v.replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n)).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
  async function unzip(buffer){
    const b=new Uint8Array(buffer),v=new DataView(b.buffer,b.byteOffset,b.length),files={};
    let e=b.length-22;while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;
    if(e<0)throw new Error('엑셀(.xlsx) 파일이 아닙니다.');
    let at=v.getUint32(e+16,true);
    for(let n=v.getUint16(e+10,true);n>0;n--){
      const method=v.getUint16(at+10,true),size=v.getUint32(at+20,true),len=v.getUint16(at+28,true),local=v.getUint32(at+42,true);
      const name=new TextDecoder().decode(b.subarray(at+46,at+46+len));
      const start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true),data=b.subarray(start,start+size);
      files[name]=async()=>new TextDecoder().decode(method===0?data:await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      at+=46+len+v.getUint16(at+30,true)+v.getUint16(at+32,true);
    }
    return files;
  }
  const texts=x=>[...x.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>unxml(m[1])).join('');
  async function readXlsx(buffer){
    const files=await unzip(buffer),sheet=Object.keys(files).filter(n=>/^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
    if(!sheet)throw new Error('엑셀에서 시트를 찾지 못했습니다.');
    const shared=files['xl/sharedStrings.xml']?[...(await files['xl/sharedStrings.xml']()).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m=>texts(m[1])):[];
    return [...(await files[sheet]()).matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(r=>{
      const row=[];
      for(const c of (r[1]||'').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const ref=(c[1].match(/\br="([A-Z]+)\d+"/)||[])[1],type=(c[1].match(/\bt="(\w+)"/)||[])[1],body=c[2]||'';
        const i=ref?[...ref].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1:row.length,raw=(body.match(/<v[^>]*>([\s\S]*?)<\/v>/)||[])[1]||'';
        row[i]=type==='inlineStr'?texts(body):type==='s'?shared[+raw]??'':unxml(raw);
      }
      return Array.from(row,x=>x??'');
    });
  }
  const readTable=text=>String(text).split(/\r?\n/).map(l=>l.split('\t'));
  // 두 화면의 열 이름이 달라 같은 뜻끼리 묶습니다. 앞이 Truck Order Tracking, 뒤가 Truck Order입니다.
  const COL={id:['LSID','요청ID'],hub:['종점','도착지'],from:['시작점','출발지'],plate:['차량번호'],dock:['접안요청','요청시간'],ton:['톤수','트럭유형'],status:['배차상태','상태'],kind:['라인타입'],left:['도크출발시간','출차시각'],car:['트럭호차'],plt:['발송팔렛수']};
  const columns=row=>{const h=row.map(x=>s(x).replace(/\s/g,''));return Object.fromEntries(Object.entries(COL).map(([k,names])=>[k,h.findIndex(x=>names.includes(x))]))};
  const isHeader=row=>{const c=columns(row);return ['id','hub','plate','dock'].every(k=>c[k]>=0)};
  const looksLikeLs=text=>readTable(text).some(isHeader);
  // 열 순서가 바뀌어도 되도록 제목으로 찾습니다.
  function parseRows(grid,site){
    const at=grid.findIndex(isHeader);
    if(at<0)throw new Error('LS Truck Order Tracking 또는 Truck Order 표의 제목 줄을 찾지 못했습니다.');
    const col=columns(grid[at]),trucks=[],skipped=[];
    for(const row of grid.slice(at+1)){
      const get=k=>col[k]<0?'':s(row[col[k]]),int=k=>Number(get(k))>0?String(Number(get(k))):'';
      const id=get('id').replace(/,/g,'');if(!id)continue;
      const lsid=/^[\d.]+(?:E\+?\d+)?$/i.test(id)?String(Number(id)):id;
      const from=(get('from').match(/MF\d+/i)||[''])[0].toUpperCase(),mine=(s(site).match(/MF\d+/i)||[''])[0].toUpperCase();
      if(from&&mine&&from!==mine){skipped.push(lsid+' (출발 '+from+')');continue}
      if(/CANCEL|취소/i.test(get('status'))){skipped.push(lsid+' (배차 취소)');continue}
      const dock=get('dock').match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})/);
      if(!dock){skipped.push(lsid+' (접안·요청 시간 없음)');continue}
      trucks.push({lsid,hub:get('hub').split('/')[0].trim(),plate:(get('plate').match(/\d{4}$/)||[get('plate')])[0],ton:get('ton'),kind:get('kind'),
        date:dock[1],dock:dock[2],left:(get('left').match(/[T ](\d{1,2}:\d{2})/)||[])[1]||'',car:int('car'),plt:int('plt')});
    }
    return {trucks,skipped};
  }
  // 표에 호차가 있으면 그대로 쓰고, 없거나 겹치면 센터별로 접안요청이 빠른 순서로 1호차, 2호차가 됩니다.
  function numbered(trucks){
    if(trucks.every(t=>t.car)&&new Set(trucks.map(t=>t.hub+'|'+t.car)).size===trucks.length)return trucks;
    const count={};
    const cars=new Map([...trucks].sort((a,b)=>a.dock.padStart(5,'0').localeCompare(b.dock.padStart(5,'0'))).map(t=>[t,String(count[t.hub]=(count[t.hub]||0)+1)]));
    return trucks.map(t=>({...t,car:cars.get(t)}));
  }
  function merge(rows,trucks,make,keys){
    const left=[...rows];
    // 차량번호가 같은 칸을 먼저 찾습니다. 호차 순서가 달라도 기사 번호·바코드가 그 차량에 남습니다.
    const plates=new Set(trucks.map(t=>t.plate).filter(Boolean));
    const out=numbered(trucks).map(t=>{let i=left.findIndex(r=>s(r.plate)&&s(r.hub)===t.hub&&s(r.plate)===t.plate);if(i<0)i=left.findIndex(r=>s(r.hub)===t.hub&&s(r.car)===t.car&&!plates.has(s(r.plate)));return make(t,i<0?null:left.splice(i,1)[0])});
    // 표에 없는 차량은 직접 넣은 값이 있을 때만 남깁니다.
    return out.concat(left.filter(r=>keys.some(k=>s(r[k]))));
  }
  // 접안요청(요청 시간) 날짜가 오늘이면 출차 보고, 그 뒤 가장 가까운 날짜면 배차 요청에 넣습니다.
  function apply(state,trucks,today){
    const next=trucks.map(t=>t.date).filter(d=>d>today).sort()[0]||'';
    const now=trucks.filter(t=>t.date===today),later=trucks.filter(t=>t.date===next),other=trucks.filter(t=>t.date!==today&&t.date!==next);
    const reports=!now.length?state.reports:merge(state.reports,now,(t,old)=>{
      const row={...(old||Teams.newReport(t.hub,t.car))};
      // 차량이 바뀌었으면 앞 차량의 기사 번호와 바코드를 남기지 않습니다.
      if(s(row.plate)&&t.plate&&s(row.plate)!==t.plate){row.phone='';row.barcode=''}
      row.car=t.car;if(t.plate)row.plate=t.plate;if(t.left)row.time=t.left;if(t.plt)row.plt=t.plt;return row;
    },['plate','plt','time','phone','note','box','barcode']);
    // Truck Order 엑셀에는 일반·간선 구분이 없어 같은 센터의 기존 칸이나 기본값을 따릅니다.
    const kindOf=hub=>([...state.dispatches,...Teams.defaults().dispatches].find(d=>s(d.hub)===hub&&s(d.kind))||{kind:'일반'}).kind;
    const dispatches=!later.length?state.dispatches:merge(state.dispatches,later,(t,old)=>({...(old||Teams.newDispatch(t.hub,t.kind||kindOf(t.hub))),car:t.car,ton:t.ton||(old?old.ton:''),time:t.dock,lsid:t.lsid}),['lsid']);
    return {reports,dispatches,dispatchDate:next||state.dispatchDate,counts:{now:now.length,later:later.length},other};
  }
  return {readXlsx,readTable,looksLikeLs,parseRows,apply};
});
