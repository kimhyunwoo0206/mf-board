'use strict';
// 팀즈 전달문(출차 보고 · 배차 요청)을 만들고, 예전에 보낸 글을 다시 입력칸으로 읽습니다.
// 회사 주소와 담당자 연락처는 김부장 요청으로 기본값에 넣었습니다(2027-01-01). 기사님 전화번호·차량바코드는 넣지 않습니다.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MfTeams=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const s=v=>String(v??'').trim();
  const unit=(v,u)=>s(v)?s(v)+u:'';
  function phone(v){
    const t=s(v),d=t.replace(/[\s-]/g,'');
    return /^01\d{8,9}$/.test(d)?d.replace(/^(\d{3})(\d{3,4})(\d{4})$/,'$1-$2-$3'):t;
  }
  const newReport=(hub='',car='1')=>({hub,car,closed:true,plate:'',plt:'',time:'',phone:'',note:'',kind:'일반',box:'',barcode:''});
  const newDispatch=(hub='',kind='일반',time='')=>({hub,kind,car:'1',ton:'5T',count:'1',time,lsid:''});
  const defaults=()=>({
    common:{site:'MF34(위드프레쉬B 사천)',wave:'DAWN WAVE 2',to:'동원',dispatchSite:'MF34(사천_위드프레쉬B)',address:'경상남도 사천시 청송길 34-60',manager:'김현우',managerPhone:'010-5260-8541'},
    reports:[newReport('동탄1HUB'),newReport('대구1HUB')],
    dispatches:[newDispatch('동탄1HUB','일반','13:20'),newDispatch('대구1HUB','간선','13:30')]
  });
  // 날마다 바뀌는 칸만 비웁니다. 센터·호차·차량 크기·도착시간·담당자는 남깁니다.
  const DAILY_REPORT=['plate','plt','time','phone','note','box','barcode'],DAILY_DISPATCH=['lsid'];
  const blank=(row,keys)=>({...row,...Object.fromEntries(keys.map(k=>[k,'']))});
  const clearReports=rows=>rows.map(r=>blank(r,DAILY_REPORT));
  const clearDispatches=rows=>rows.map(r=>blank(r,DAILY_DISPATCH));

  const line=(label,value)=>(label+' : '+value).trimEnd();
  function reportText(r,c){
    return [s(c.site),line('1. 센 터',s(r.hub)),line('2. 출 차',unit(r.car,'호차')+(r.closed?'[마감]':'')),line('3. 차 량',s(r.plate)),
      line('4. 수 량',unit(r.plt,'PLT')),line('5.출차시간',s(r.time)),line('6.기사정보',phone(r.phone)),line('7.특이사항',s(r.note)),
      line(s(r.kind)||'일반',unit(r.box,'BOX')),line('8.차량바코드',s(r.barcode)),'■'+s(c.wave)+' 출고 요청 드립니다.'].join('\n');
  }
  const reportsText=(rows,c)=>rows.map(r=>reportText(r,c)).join('\n');
  // 2027-01-02 → 1월 2일(토)
  function dateLabel(v){
    const m=s(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m?+m[2]+'월 '+ +m[3]+'일('+'일월화수목금토'[new Date(Date.UTC(+m[1],m[2]-1,+m[3])).getUTCDay()]+')':'';
  }
  const nextDay=day=>new Date(Date.parse(day+'T00:00:00Z')+864e5).toISOString().slice(0,10);
  function dispatchText(rows,c,date){
    const head=['@'+s(c.to)+' 담당자님',(dateLabel(date)+' 진행되는 Mobile Flex 배차 요청드립니다.').trim(),s(c.dispatchSite),line('주소',s(c.address)),line('담당자',[s(c.manager),phone(c.managerPhone)].filter(Boolean).join(' / '))];
    const cars=rows.map(d=>['',s(d.hub)+(s(d.kind)?'('+s(d.kind)+')':''),line('차량','['+unit(d.car,'호')+'] '+[s(d.ton),unit(d.count,'대'),s(d.time)].filter(Boolean).join(' / ')),line('LSID',s(d.lsid))]);
    return head.concat(...cars).join('\n');
  }

  // 빈칸, 숫자 형식, 차량끼리 같은 번호(복사 실수)를 알려 줍니다. 복사는 막지 않습니다.
  function check(rows,fields,uniques){
    const out=[];
    rows.forEach((r,i)=>{
      const who=(s(r.hub)||(i+1)+'번째 차량')+' '+unit(r.car,'호차');
      const empty=fields.filter(([k])=>!s(r[k])).map(([,label])=>label);
      if(empty.length)out.push(who+' 빈칸: '+empty.join(', '));
      for(const [k,label,re] of fields)if(re&&s(r[k])&&!re.test(s(r[k])))out.push(who+' '+label+' 형식 확인: '+s(r[k]));
      for(const [k,label] of uniques)if(s(r[k])&&rows.findIndex(x=>s(x[k])===s(r[k]))<i)out.push(who+' '+label+'가 다른 차량과 같습니다: '+s(r[k]));
    });
    return out;
  }
  const INT=/^\d+$/,TIME=/^([01]?\d|2[0-3]):[0-5]\d$/,MOBILE=/^01\d-?\d{3,4}-?\d{4}$/;
  const checkReports=rows=>check(rows,[['hub','센터'],['car','호차',INT],['plate','차량번호'],['plt','PLT',INT],['time','출차시간',TIME],['phone','기사 전화번호',MOBILE],['box','BOX',INT],['barcode','차량바코드',INT]],[['plate','차량번호'],['barcode','차량바코드']]);
  const checkDispatches=(rows,c,date)=>(dateLabel(date)?[]:['배차 날짜 빈칸']).concat([['address','주소'],['manager','담당자'],['managerPhone','담당자 전화번호']].filter(([k])=>!s(c[k])).map(([,l])=>l+' 빈칸'),
    check(rows,[['hub','센터'],['car','호차',INT],['ton','차량 크기'],['count','대수',INT],['time','시간',TIME],['lsid','LSID',INT]],[['lsid','LSID']]));

  // 메모장·팀즈에 있던 기존 글을 읽습니다. 알아본 항목만 돌려줍니다.
  function parse(text){
    const common={},reports=[],dispatches=[];let r=null,d=null,prev='';
    for(const raw of String(text).split(/\r?\n/)){
      const t=raw.trim();if(!t)continue;
      const m=t.match(/^(?:\d\s*\.\s*)?([^:：]+?)\s*[:：]\s*(.*)$/),key=m?m[1].replace(/\s/g,''):'',v=m?m[2].trim():'';
      let x;
      if(key==='센터'){r=newReport(v);d=null;reports.push(r);if(/^MF/i.test(prev))common.site=prev;}
      else if(key==='주소')  {common.address=v;r=null;if(/^MF/i.test(prev))common.dispatchSite=prev;}
      else if(key==='담당자'){const [n,...p]=v.split('/');common.manager=n.trim();common.managerPhone=p.join('/').trim();}
      else if(key==='LSID'){if(d)d.lsid=v;}
      else if(key==='차량'&&/^\[/.test(v)){
        const h=prev.match(/^(.+?)(?:\(([^)]*)\))?$/);r=null;d=newDispatch(h?h[1].trim():'',h&&h[2]||'');dispatches.push(d);
        x=v.match(/^\[\s*(.*?)\s*호?\s*\]\s*(.*)$/);
        if(x){const p=x[2].split('/').map(y=>y.trim());d.car=x[1];d.ton=p[0]||'';d.count=(p[1]||'').replace(/\s*대$/,'');d.time=p[2]||'';}
      }
      else if((x=t.match(/^@(.+?)\s*담당자님/)))common.to=x[1];
      else if((x=t.match(/^■\s*(.+?)\s*출고\s*요청/))){common.wave=x[1];r=null;}
      else if(r&&key){
        if(key==='출차'){r.closed=/마감/.test(v);r.car=v.replace(/\[.*$/,'').replace(/\s*호차?\s*$/,'').trim();}
        else if(key==='차량')r.plate=v;
        else if(key==='수량')r.plt=v.replace(/\s*PLT$/i,'');
        else if(key==='출차시간')r.time=v;
        else if(key==='기사정보')r.phone=v;
        else if(key==='특이사항')r.note=v;
        else if(key==='차량바코드')r.barcode=v;
        else if(/BOX$/i.test(v)||key==='일반'){r.kind=key;r.box=v.replace(/\s*BOX$/i,'');}
      }
      prev=t;
    }
    return {common,reports,dispatches};
  }
  return {phone,newReport,newDispatch,defaults,clearReports,clearDispatches,reportText,reportsText,dateLabel,nextDay,dispatchText,checkReports,checkDispatches,parse};
});
