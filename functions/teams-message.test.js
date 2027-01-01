const {test}=require('node:test');
const assert=require('node:assert/strict');
const T=require('../teams-message');
// 2027-01-01 사진의 양식. 전화번호·바코드·LSID·주소는 가짜 값입니다.
const report=`MF34(위드프레쉬B 사천)
1. 센 터 : 동탄1HUB
2. 출 차 : 1호차[마감]
3. 차 량 : 1111
4. 수 량 : 2PLT
5.출차시간 :
6.기사정보 : 010-0000-0001
7.특이사항 :
일반 : 119BOX
8.차량바코드 : 0100000001
■DAWN WAVE 2 출고 요청 드립니다.
MF34(위드프레쉬B 사천)
1. 센 터 : 대구1HUB
2. 출 차 : 1호차[마감]
3. 차 량 : 2222
4. 수 량 : 1PLT
5.출차시간 : 13:40
6.기사정보 : 010-0000-0002
7.특이사항 :
일반 : 38BOX
8.차량바코드 : 0100000002
■DAWN WAVE 2 출고 요청 드립니다.`;
const dispatch=`@동원 담당자님
1월 2일(토) 진행되는 Mobile Flex 배차 요청드립니다.
MF34(사천_위드프레쉬B)
주소 : 테스트시 테스트길 1
담당자 : 홍길동 / 010-0000-0000

동탄1HUB(일반)
차량 : [1호] 5T / 1대 / 13:20
LSID : 10000001

대구1HUB(간선)
차량 : [1호] 5톤 / 1대 / 13:30
LSID : 10000002`;
test('both messages round-trip exactly, including when pasted together',()=>{
  const p=T.parse(report+'\n\n'+dispatch),c={...T.defaults().common,...p.common};
  assert.equal(p.reports.length,2);assert.equal(p.dispatches.length,2);
  assert.equal(T.reportsText(p.reports,c),report);assert.equal(T.dispatchText(p.dispatches,c,'2027-01-02'),dispatch);
  const q=T.parse(dispatch+'\n'+report);assert.deepEqual(q.reports,p.reports);assert.deepEqual(q.dispatches,p.dispatches);
});
test('variant spacing from notepad and chat is read',()=>{
  const r=T.parse('1. 센 터 : 동탄1HUB\r\n5. 출차시간 : 13:05\r\n일반 :  119BOX\r\n8. 차량바코드 : 0100000001').reports[0];
  assert.equal(r.time,'13:05');assert.equal(r.box,'119');assert.equal(r.barcode,'0100000001');
});
test('warnings name blanks, bad formats and numbers shared by two trucks',()=>{
  const {reports}=T.parse(report);
  assert.deepEqual(T.checkReports(reports),['동탄1HUB 1호차 빈칸: 출차시간']);
  reports[0].time='25:00';reports[1].barcode=reports[0].barcode;
  assert.deepEqual(T.checkReports(reports),['동탄1HUB 1호차 출차시간 형식 확인: 25:00','대구1HUB 1호차 차량바코드가 다른 차량과 같습니다: 0100000001']);
});
test('daily clear keeps fixed values; phone is hyphenated; unrelated text yields nothing',()=>{
  const p=T.parse(report+'\n'+dispatch);
  const r=T.clearReports(p.reports)[0],d=T.clearDispatches(p.dispatches)[1];
  assert.equal(r.hub,'동탄1HUB');assert.equal(r.car,'1');assert.equal(r.barcode+r.phone+r.box+r.plate,'');
  assert.equal(d.time,'13:30');assert.equal(d.lsid,'');
  assert.equal(T.phone('01000000001'),'010-0000-0001');
  const n=T.parse('아무 글\n안녕: 하세요');assert.equal(n.reports.length+n.dispatches.length+Object.keys(n.common).length,0);
});
