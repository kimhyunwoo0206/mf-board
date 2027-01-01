'use strict';
// 쿠팡 LS Truck Order Tracking 엑셀(또는 그 표를 복사한 글)을 읽어 팀즈 전달문 칸에 맞춥니다.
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
  const isHeader=row=>{const h=row.map(x=>s(x).replace(/\s/g,''));return h.includes('LSID')&&h.includes('종점')&&h.includes('차량번호')&&h.includes('접안요청')};
  const looksLikeLs=text=>readTable(text).some(isHeader);
  // 열 순서가 바뀌어도 되도록 제목으로 찾습니다.
  function parseRows(grid,site){
    const at=grid.findIndex(isHeader);
    if(at<0)throw new Error('LS Truck Order Tracking 표의 제목 줄(LS ID·종점·차량번호·접안요청)을 찾지 못했습니다.');
    const head=grid[at].map(x=>s(x).replace(/\s/g,'')),trucks=[],skipped=[];
    for(const row of grid.slice(at+1)){
      const get=k=>{const i=head.indexOf(k);return i<0?'':s(row[i])};
      const id=get('LSID').replace(/,/g,'');if(!id)continue;
      const lsid=/^[\d.]+(?:E\+?\d+)?$/i.test(id)?String(Number(id)):id;
      const from=(get('시작점').match(/MF\d+/i)||[''])[0].toUpperCase(),mine=(s(site).match(/MF\d+/i)||[''])[0].toUpperCase();
      if(from&&mine&&from!==mine){skipped.push(lsid+' (출발 '+from+')');continue}
      if(/CANCEL|취소/i.test(get('배차상태'))){skipped.push(lsid+' (배차 취소)');continue}
      const dock=get('접안요청').match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})/);
      if(!dock){skipped.push(lsid+' (접안요청 시간 없음)');continue}
      trucks.push({lsid,hub:get('종점').split('/')[0].trim(),plate:(get('차량번호').match(/\d{4}$/)||[get('차량번호')])[0],ton:get('톤수'),kind:get('라인타입'),
        date:dock[1],dock:dock[2],left:(get('도크출발시간').match(/[T ](\d{1,2}:\d{2})/)||[])[1]||''});
    }
    return {trucks,skipped};
  }
  // 같은 센터로 가는 차량은 접안요청 시간이 빠른 순서로 1호차, 2호차가 됩니다.
  function numbered(trucks){
    const count={};
    const cars=new Map([...trucks].sort((a,b)=>a.dock.padStart(5,'0').localeCompare(b.dock.padStart(5,'0'))).map(t=>[t,String(count[t.hub]=(count[t.hub]||0)+1)]));
    return trucks.map(t=>({...t,car:cars.get(t)}));
  }
  function merge(rows,trucks,make,keys){
    const left=[...rows];
    const out=numbered(trucks).map(t=>{const i=left.findIndex(r=>s(r.hub)===t.hub&&s(r.car)===t.car);return make(t,i<0?null:left.splice(i,1)[0])});
    // 표에 없는 차량은 직접 넣은 값이 있을 때만 남깁니다.
    return out.concat(left.filter(r=>keys.some(k=>s(r[k]))));
  }
  // 접안요청 날짜가 오늘이면 출차 보고, 내일이면 명일 배차 요청에 넣습니다.
  function apply(state,trucks,today){
    const next=new Date(Date.parse(today+'T00:00:00Z')+864e5).toISOString().slice(0,10);
    const now=trucks.filter(t=>t.date===today),later=trucks.filter(t=>t.date===next),other=trucks.filter(t=>t.date!==today&&t.date!==next);
    const reports=!now.length?state.reports:merge(state.reports,now,(t,old)=>{
      const row={...(old||Teams.newReport(t.hub,t.car))};
      // 차량이 바뀌었으면 앞 차량의 기사 번호와 바코드를 남기지 않습니다.
      if(s(row.plate)&&t.plate&&s(row.plate)!==t.plate){row.phone='';row.barcode=''}
      if(t.plate)row.plate=t.plate;if(t.left)row.time=t.left;return row;
    },['plate','plt','time','phone','note','box','barcode']);
    const dispatches=!later.length?state.dispatches:merge(state.dispatches,later,(t,old)=>({...(old||Teams.newDispatch(t.hub,t.kind)),car:t.car,ton:t.ton||(old?old.ton:''),time:t.dock,lsid:t.lsid}),['lsid']);
    return {reports,dispatches,counts:{now:now.length,later:later.length},other};
  }
  return {readXlsx,readTable,looksLikeLs,parseRows,apply};
});
