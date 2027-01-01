'use strict';
// 쿠팡 간선출차확인서(LinehaulSlip) PDF의 글자를 읽어 출차 보고 칸에 맞춥니다.
// 파일은 브라우저 안에서만 읽고 어디에도 올리지 않습니다.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./teams-message'));else root.MfSlip=factory(root.MfTeams);})(typeof globalThis!=='undefined'?globalThis:this,function(Teams){
  const s=v=>String(v??'').trim();
  // 한 쪽의 글자 조각({str,x,y})에서 제목 칸 오른쪽의 값을 읽습니다. 연락처는 두 줄로 나뉘어 있어 위에서 아래로 잇습니다.
  function parsePage(items){
    const list=items.map(i=>({t:s(i.str),x:i.x,y:i.y})).filter(i=>i.t),find=t=>list.find(i=>i.t.replace(/\s/g,'')===t);
    if(!find('간선출차확인서')||!find('트럭바코드'))return null;
    const value=(label,right)=>{
      const a=find(label);if(!a)return '';
      const b=typeof right==='string'?find(right)?.x:right;
      return list.filter(i=>i.x>a.x+20&&i.x<(b??Infinity)&&Math.abs(i.y-a.y)<=10).sort((p,q)=>q.y-p.y||p.x-q.x).map(i=>i.t).join('').replace(/\s/g,'');
    };
    const NAME=168; // 출발지·도착지 이름 칸의 오른쪽 끝(pt). 그다음 칸은 주소입니다.
    const slip={date:value('운행일자'),plate:value('차량번호').replace(/^.*?(\d{4})$/,'$1'),phone:Teams.phone(value('연락처','트럭바코드')),barcode:value('트럭바코드'),from:value('출발지',NAME),hub:value('도착지',NAME)};
    const bad=[['운행일자',/^\d{4}-\d{2}-\d{2}$/,slip.date],['도착지',/./,slip.hub],['차량번호',/^\d{4}$/,slip.plate],['트럭바코드',/^\d{8,}$/,slip.barcode]].filter(([,re,v])=>!re.test(v)).map(([l])=>l);
    if(bad.length)throw new Error('간선출차확인서에서 읽지 못한 칸: '+bad.join(', '));
    return slip;
  }
  // 차량번호가 같은 칸, 그다음 같은 센터의 빈 칸에 넣고, 없으면 다음 호차로 추가합니다.
  function apply(reports,slips,today,site){
    const rows=reports.map(r=>({...r})),filled=[],skipped=[],mf=v=>(s(v).match(/MF\d+/i)||[''])[0].toUpperCase();
    for(const p of slips){
      if(p.date!==today){skipped.push(p.hub+' '+p.plate+' (운행일자 '+p.date+')');continue}
      if(mf(p.from)&&mf(site)&&mf(p.from)!==mf(site)){skipped.push(p.hub+' '+p.plate+' (출발 '+p.from+')');continue}
      const hub=rows.filter(r=>s(r.hub)===p.hub);
      let row=hub.find(r=>s(r.plate)===p.plate)||hub.find(r=>!s(r.plate));
      if(!row){row=Teams.newReport(p.hub,String(Math.max(0,...hub.map(r=>Number(r.car)||0))+1));rows.push(row)}
      row.plate=p.plate;row.barcode=p.barcode;if(p.phone)row.phone=p.phone;
      filled.push(p.hub+' '+row.car+'호차('+p.plate+')');
    }
    return {reports:rows,filled,skipped};
  }
  return {parsePage,apply};
});
