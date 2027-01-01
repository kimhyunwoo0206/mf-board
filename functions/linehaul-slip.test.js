const {test}=require('node:test');
const assert=require('node:assert/strict');
const T=require('../teams-message'),S=require('../linehaul-slip'),L=require('../ls-truck-import');
// 2027-01-01 간선출차확인서 PDF의 글자 위치입니다. 이름·번호는 모두 가짜입니다.
const page=(o={})=>[[260,783,'간선출차확인서'],[378,794,'운행일자'],[464,794,o.date||'2027-01-01'],[378,777,'차량번호'],[463,777,o.plate||'서울00바2222'],[51,755,'운행정보'],[125,755,'성함'],[186,755,'홍길동'],[251,755,'연락처'],[304,760,'010-0000-'],[319,750,'0002'],[373,755,'트럭바코드'],[471,764,o.barcode||'0100000002'],
  [55,729,'출발지'],[121,729,o.from||'MF34'],[211,729,'테스트시 테스트길 1'],[377,736,'도착 일시'],[377,722,'출발 일시'],[55,701,'도착지'],[112,701,'대구1HUB'],[173,706,'긴 주소 첫 줄'],[229,696,'둘째 줄'],[377,708,'도착 일시']].map(([x,y,str])=>({x,y,str}));
const today='2027-01-01',site='MF34(위드프레쉬B 사천)';
test('reads the split phone, barcode, plate and destination without mixing in the address',()=>{
  assert.deepEqual(S.parsePage(page()),{date:today,plate:'2222',phone:'010-0000-0002',barcode:'0100000002',from:'MF34',hub:'대구1HUB'});
  assert.equal(S.parsePage([{str:'다른 문서',x:1,y:1}]),null);
  assert.throws(()=>S.parsePage(page({barcode:'없음'})),/트럭바코드/);
});
test('fills the matching hub, keeps typed values, and re-upload does not duplicate',()=>{
  const st=T.defaults().reports;st[1].box='38';
  const a=S.apply(st,[S.parsePage(page())],today,site),b=S.apply(a.reports,[S.parsePage(page())],today,site);
  assert.equal(b.reports.length,2);assert.deepEqual([b.reports[1].plate,b.reports[1].barcode,b.reports[1].box,b.reports[0].plate],['2222','0100000002','38','']);
  const c=S.apply(b.reports,[S.parsePage(page({plate:'서울00바4444',barcode:'0100000004'}))],today,site).reports;
  assert.deepEqual([c.length,c[2].hub,c[2].car,c[2].plate],[3,'대구1HUB','2','4444']);
});
test('another day or another site is not used',()=>{
  const r=S.apply(T.defaults().reports,[S.parsePage(page({date:'2026-12-31'})),S.parsePage(page({from:'MF31'}))],today,site);
  assert.equal(r.filled.length,0);assert.equal(r.skipped.length,2);
});
test('an LS workbook loaded after the slips keeps each phone and barcode with its own plate',()=>{
  const reports=S.apply([],[{date:today,plate:'1111',phone:'a',barcode:'1',hub:'대구1HUB'},{date:today,plate:'2222',phone:'b',barcode:'2',hub:'대구1HUB'}],today,site).reports;
  const t=(plate,dock)=>({hub:'대구1HUB',plate,dock,date:today,lsid:plate});
  const r=L.apply({reports,dispatches:[]},[t('1111','15:00'),t('2222','13:00')],today).reports;
  assert.deepEqual(r.map(x=>[x.plate,x.car,x.phone,x.barcode]),[['1111','2','a','1'],['2222','1','b','2']]);
});
