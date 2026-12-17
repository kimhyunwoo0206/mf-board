const {test}=require('node:test');
const assert=require('node:assert/strict');
const {looksLikeScreen,parseScreen}=require('../stock-screen-import');
const {inspect,parseStock}=require('./stock-import');
const catalog=require('./catalog.json');
// 2026-12-17 쿠팡 재고조회(inventory/list) 화면 사진을 사람이 옮겨 적은 표본입니다(실시간 데이터가 아님).
const head='인벤토리 ID\t유형\t로케이션\tSKU ID\tSKU\n등급\t상품 바코드\t상품명\tLPN\t수량\t할당수량\t유통기한\t판매여부\t매입\n구분\t업체명';
const row=(id,loc,sku,grade,bc,name,lpn,qty,alloc=0)=>[id,'피킹',loc,sku,grade,bc,name,lpn,qty,alloc,'일반상품','판매가능','쿠팡 상품','(주)위드프레쉬'].join('\t');
const P='[로켓프레시] 위드프레쉬 산지직송 ';
const rows=[
 row('44988695334','672-A1-1-1','209011160','A','8809929791431',P+'남해안 활 홍가리비 1.5kg','100648706663',1),
 row('7100014151813','672-A1-1-2','203856824','A','8809929791004',P+'국내산 생물 홍합 1kg','100674592231',9,1),
 row('7100142273247','672-A1-1-3','203690733','A','8809929791271',P+'국내산 손질 오징어(해동) 500g','100773746282',60),
 row('7100105131182','672-A1-1-5','203856788','B','8809929791073',P+'국내산 생물 뿔소라 600g','100739047855',15),
 row('7100105132777','672-A1-1-6','203856823','C','8809929791066',P+'국내산 생물 뿔소라 1kg','10718069679',29),
 row('7100105133833','672-A1-1-7','203856823','C','8809929791066',P+'국내산 생물 뿔소라 1kg','10709694165',1),
];
const table=[head,...rows].join('\r\n');
const register=text=>{const info=inspect(text);return parseStock(text,{columns:info.mapping,hasHeader:info.hasHeader,catalog});};

test('screen copy is detected; excel 9-column copy and WMS table are not',()=>{
 assert.equal(looksLikeScreen(table),true);
 assert.equal(looksLikeScreen(rows.join('\n')),true);
 assert.equal(looksLikeScreen('44988695334\t피킹\t672-A1-1-1\t209011160\t77611130\tA\t8809929791431\t홍가리비\t1'),false);
});
test('screen rows are read and summed per SKU with the existing parser, allocation not subtracted',()=>{
 const s=parseScreen(table);
 assert.deepEqual(s.errors,[]);assert.equal(s.rowCount,6);assert.equal(s.total,115);assert.equal(s.allocated,1);
 assert.deepEqual(s.rows[0],{rowId:'44988695334',location:'672-A1-1-1',skuId:'209011160',grade:'A',barcode:'8809929791431',name:P+'남해안 활 홍가리비 1.5kg',lpn:'100648706663',quantity:1,line:4});
 const r=register(s.text);
 assert.equal(r.verified,true);assert.equal(r.total,115);assert.equal(r.sourceRowCount,6);assert.equal(r.pendingCount,0);
 const by=Object.fromEntries(r.rows.map(x=>[x.name,x]));
 assert.equal(by['생물 뿔소라 1kg'].quantity,30);assert.equal(by['생물 뿔소라 1kg'].sourceRowCount,2);
 assert.equal(by['생물 뿔소라 600g'].quantity,15);assert.equal(by['생물 홍합 1kg'].quantity,9);
 // 화면의 SKU ID는 내부 SKU라 외부 SKU ID로 저장하지 않습니다.
 assert.ok(r.rows.every(x=>x.productId!=='203856823'));
});
test('one row per line is read by fixed columns: name = 7th, quantity = 9th',()=>{
 const s=parseScreen(table);assert.equal(s.mode,'fixed');
 // 9열에 숫자가 아닌 값이 오면 추측하지 않고 오류로 알립니다.
 const bad=row('7100105199999','672-A1-2-2','203856823','C','8809929791066',P+'국내산 생물 뿔소라 1kg','10700000001','-');
 assert.match(parseScreen(head+'\n'+bad).errors.join('\n'),/9열\(수량\)/);
 // 빈 LPN 칸이 있어도 9열을 수량으로 읽습니다.
 assert.equal(parseScreen(row('45027681117','672-A1-1-9','210121806','B','8809929791400',P+'조림용 토막 고등어 800g','',7,2)).rows[0].quantity,7);
});
test('cells split over lines by icons/dropdowns are still read',()=>{
 const split=rows.map(r=>r.replace(/^(\d+)\t/,'$1\n\t').replace(/\t(1\d{10,11})\t/,'\t$1\n\t')).join('\n');
 const s=parseScreen(head+'\n'+split);
 assert.deepEqual(s.errors,[]);assert.equal(s.mode,'tokens');assert.equal(s.rowCount,6);assert.equal(s.total,115);assert.equal(s.rows[4].rowId,'7100105132777');assert.equal(s.rows[4].lpn,'10718069679');
});
test('empty LPN cell still reads quantity',()=>{
 const s=parseScreen(row('45027681117','672-A1-1-9','210121806','B','8809929791400',P+'조림용 토막 고등어 800g','',7,2));
 assert.deepEqual(s.errors,[]);assert.equal(s.rows[0].quantity,7);
});
test('pasting the same page twice is blocked; next page appended is fine',()=>{
 assert.match(parseScreen(table+'\n'+table).errors.join('\n'),/중복/);
 const s=parseScreen(table+'\n'+head+'\n'+row('7100154915766','672-A1-1-13','209444443','A','8809929791479',P+'통영 생굴 800g(가열조리용)','100781901841',1));
 assert.deepEqual(s.errors,[]);assert.equal(s.rowCount,7);
});
test('unknown barcode stays as new SKU to check',()=>{
 const s=parseScreen(table+'\n'+row('7100000000001','672-A1-2-1','299999999','A','8809929799999','신규 상품','100000000001',4));
 const r=register(s.text);assert.equal(r.verified,true);assert.equal(r.pendingCount,1);assert.equal(r.total,119);
});
test('headerless 9-column copy (인벤토리 ID~수량) is read by barcode, so no item with stock shows 0',()=>{
 const nine=rows.map(r=>r.split('\t').slice(0,9).join('\t')).join('\n');
 assert.equal(looksLikeScreen(nine),true);
 const s=parseScreen(nine);assert.deepEqual(s.errors,[]);assert.equal(s.total,115);
 const r=register(s.text);assert.equal(r.pendingCount,0);assert.equal(r.total,115);
});
test('name-only matching ignores usage notes like (가열조리용)',()=>{
 const r=parseStock(P+'통영 생굴 800g(가열조리용)\t3',{columns:{name:0,quantity:1},hasHeader:false,catalog});
 assert.equal(r.pendingCount,0);assert.equal(r.rows[0].barcode,'8809929791479');
});
test('unrelated text is rejected',()=>{
 assert.match(parseScreen('인벤토리 ID\t유형\t로케이션').errors.join('\n'),/재고 행을 찾지 못했습니다/);
});
