const {test}=require('node:test');
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const T=require('../teams-message'),L=require('../ls-truck-import');
// 2027-01-01 LS 엑셀의 열 이름과 값 모양입니다. 번호는 모두 가짜입니다.
const head=['LS ID','그룹 ID','배차 상태','시작점','종점','라인 타입','차량번호','톤수','접안요청','게이트 도착 시간','도크 출발 시간','게이트 도착 시간'];
const truck=(id,hub,plate,dock,o={})=>[id,'27FR2',o.status||'CONFIRMED',(o.from||'MF34')+'/ HUB',hub+'/ HUB','일반',plate,'5T',dock,'',o.left||'',''];
const today='2027-01-01',site='MF34(위드프레쉬B 사천)';
const two=[head,truck('10000002.0','동탄1HUB','경기00사1111','2027-01-01 13:20:00'),truck('10000001.0','대구1HUB','서울00바2222','2027-01-01 13:30:00')];
function xlsx(grid){
  const col=i=>(i>25?String.fromCharCode(64+Math.floor(i/26)):'')+String.fromCharCode(65+i%26);
  const sheet='<worksheet><sheetData>'+grid.map((r,y)=>'<row r="'+(y+1)+'">'+r.map((v,x)=>{const a='<c r="'+col(x)+(y+1)+'"';return v===''?a+'/>':/^[\d.]+$/.test(v)?a+' t="n"><v>'+v+'</v></c>':a+' t="inlineStr"><is><t>'+v.replace(/>/g,'&gt;')+'</t></is></c>'}).join('')+'</row>').join('')+'</sheetData></worksheet>';
  const name=Buffer.from('xl/worksheets/sheet1.xml'),data=zlib.deflateRawSync(sheet),h=Buffer.alloc(30),c=Buffer.alloc(46),e=Buffer.alloc(22);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(8,8);h.writeUInt16LE(name.length,26);
  c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(8,10);c.writeUInt32LE(data.length,20);c.writeUInt16LE(name.length,28);
  e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(1,10);e.writeUInt32LE(30+name.length+data.length,16);
  return Buffer.concat([h,name,data,c,name,e]);
}
test('today rows from the xlsx fill plates only in the departure report and keep typed values',async()=>{
  const st=T.defaults();st.reports[1].box='38';
  const p=L.parseRows(await L.readXlsx(xlsx(two)),site),r=L.apply(st,p.trucks,today);
  assert.deepEqual(r.reports.map(x=>[x.hub,x.car,x.plate,x.time,x.box]),[['동탄1HUB','1','1111','',''],['대구1HUB','1','2222','','38']]);
  assert.equal(p.trucks[0].lsid,'10000002');assert.equal(r.dispatches,st.dispatches);
});
test('tomorrow rows fill LSID and dock time in the dispatch request, keeping the saved 간선 label',()=>{
  const grid=two.map(r=>r.map(v=>v.replace('2027-01-01','2027-01-02'))),text=grid.map(r=>r.join('\t')).join('\r\n');
  assert.ok(L.looksLikeLs(text));assert.ok(!L.looksLikeLs('1. 센 터 : 동탄1HUB'));
  const st=T.defaults(),r=L.apply(st,L.parseRows(L.readTable(text),site).trucks,today);
  assert.deepEqual(r.dispatches.map(d=>[d.hub,d.kind,d.ton,d.time,d.lsid]),[['동탄1HUB','일반','5T','13:20','10000002'],['대구1HUB','간선','5T','13:30','10000001']]);
  assert.equal(r.reports,st.reports);
});
test('second truck to a hub is numbered by dock time; a swapped truck drops the old driver',()=>{
  const st=T.defaults();Object.assign(st.reports[0],{plate:'9999',phone:'010-0000-0009',barcode:'0100000009',box:'5'});
  const p=L.parseRows([head,truck('3','동탄1HUB','경기00사3333','2027-01-01 15:00:00'),two[1]],site),r=L.apply(st,p.trucks,today).reports;
  assert.deepEqual(r.map(x=>[x.hub,x.car,x.plate,x.phone,x.barcode]),[['동탄1HUB','2','3333','',''],['동탄1HUB','1','1111','','']]);
});
test('other sites, cancelled and old rows are not used; a wrong file is refused',()=>{
  const p=L.parseRows([head,truck('1','동탄1HUB','가1111','2027-01-01 13:20:00',{from:'MF31'}),truck('2','동탄1HUB','가1111','2027-01-01 13:20:00',{status:'CANCELED'}),truck('3','동탄1HUB','가1111','2026-12-31 13:20:00',{left:'2026-12-31 13:41:00'})],site);
  assert.equal(p.skipped.length,2);assert.equal(p.trucks[0].left,'13:41');
  const r=L.apply(T.defaults(),p.trucks,today);assert.equal(r.other.length,1);assert.deepEqual(r.counts,{now:0,later:0});
  assert.throws(()=>L.parseRows([['품목','수량']],site),/제목 줄/);
});
test('Truck Order export uses its own column names and truck numbers',()=>{
  const h=['요청 ID','생성 일자','생성 일자','요청 시간','팔렛수','트럭 유형','출발지','시작점 위치 코드','도착지','종점 위치 코드','차량 번호','트럭 호차','상태','출차 시각','발송 팔렛 수'];
  const row=(id,day,hub,car,o={})=>[id,day,'2027-01-01 13:14:44',day+' 13:20:00','0.0','5T','MF34','MF34_H',hub,'X',o.plate||'',car,'SUBMITTED',o.left||'',o.plt||''];
  const p=L.parseRows([h,row('10000012.0','2027-01-02','동탄1HUB','2.0'),row('10000011.0','2027-01-02','동탄1HUB','1.0'),row('10000010.0','2027-01-01','대구1HUB','1.0',{plate:'서울00바2222',left:'2027-01-01 13:41:00',plt:'1.0'})],site);
  const r=L.apply(T.defaults(),p.trucks,today);
  assert.deepEqual(r.dispatches.map(d=>[d.hub,d.car,d.ton,d.time,d.lsid]),[['동탄1HUB','2','5T','13:20','10000012'],['동탄1HUB','1','5T','13:20','10000011']]);
  assert.deepEqual(r.reports.map(x=>[x.hub,x.plate,x.time,x.plt]),[['대구1HUB','2222','13:41','1']]);
});
test('dispatch date comes from the sheet, using the nearest future day',()=>{
  const at=d=>two.slice(1).map(r=>r.map(v=>v.replace('2027-01-01',d)));
  const r=L.apply({...T.defaults(),dispatchDate:'2027-01-02'},L.parseRows([head,...at('2027-01-05'),...at('2027-01-04')],site).trucks,today);
  assert.equal(r.dispatchDate,'2027-01-04');assert.equal(T.dateLabel(r.dispatchDate),'1월 4일(월)');assert.equal(r.counts.later,2);assert.equal(r.other.length,2);
  assert.equal(L.apply({...T.defaults(),dispatchDate:'2027-01-02'},[],today).dispatchDate,'2027-01-02');
  assert.equal(T.nextDay('2026-12-31'),'2027-01-01');
});
