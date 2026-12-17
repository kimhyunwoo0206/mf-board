'use strict';
(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory();
  else root.MfStockScreen=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  // 쿠팡 재고조회(inventory/list) 화면의 표를 그대로 복사해 붙여넣은 내용을 읽습니다.
  // 열: 인벤토리 ID · 유형 · 로케이션 · SKU ID · SKU 등급 · 상품 바코드 · 상품명 · LPN · 수량 · 할당수량 · 유통기한 · 판매여부 · 매입구분 · 업체명
  // 브라우저 복사는 셀 안 아이콘·드롭다운 때문에 한 행이 여러 줄로 쪼개질 수 있어, 줄이 아니라 '칸(토큰)' 순서로 읽습니다.
  // 13자리 상품 바코드를 기준으로 왼쪽에서 인벤토리 ID·로케이션·SKU ID를, 오른쪽에서 상품명·LPN·수량·할당수량을 찾습니다.
  // 결과는 기존 재고 등록 파서(stock-import.js)가 읽는 열 제목 포함 표로 바꿔 돌려주므로 집계·검산·저장은 기존과 같습니다.
  // 화면의 SKU ID는 쿠팡 내부 SKU ID라서 외부 SKU ID로 쓰지 않습니다. 상품은 바코드로 연결합니다.
  const BARCODE=/^\d{13}$/,NUM=/^(?:\d+|\d{1,3}(?:,\d{3})+)$/,LOCATION=/^[A-Za-z0-9]{1,6}(?:-[A-Za-z0-9]+){2,}$/,LONGID=/^\d{6,}$/;
  const SCREEN_WORDS=/할당\s*수량|판매\s*여부|판매가능|판매불가|판매중지|매입\s*구분|\bLPN\b/;
  function tokens(text){
    const out=[];
    String(text).replace(/^\uFEFF/,'').split(/\r?\n/).forEach((line,n)=>{
      line.split('\t').forEach(cell=>{const v=cell.replace(/^"+|"+$/g,'').trim();if(v)out.push({v,n:n+1});});
    });
    return out;
  }
  function looksLikeScreen(text){
    const s=String(text);
    if(!/(^|[\t\r\n"])\d{13}([\t\r\n"]|$)/.test(s))return false;
    if(SCREEN_WORDS.test(s))return true;
    // 머리글 없이 데이터만 복사한 경우: 바코드가 있는 줄의 칸 수가 엑셀 형식(9~10열)보다 많습니다.
    // 인벤토리 ID~수량(9열)만 복사한 경우도 6열 바코드·7열 상품명·9열 수량이면 화면 형식으로 읽어 바코드로 연결합니다.
    return s.split(/\r?\n/).some(line=>{const c=line.split('\t').map(x=>x.replace(/^"+|"+$/g,'').trim());
      return (c.length>=12&&c.some(x=>BARCODE.test(x)))||(c.length>=9&&BARCODE.test(c[5])&&!!c[6]&&!NUM.test(c[6])&&NUM.test(c[8]));});
  }
  const clean=s=>String(s).replace(/[\t\r\n"]/g,' ').replace(/\s+/g,' ').trim();
  // 고정 열(1부터): 1 인벤토리 ID · 3 로케이션 · 6 상품 바코드 · 7 상품명 · 8 LPN · 9 수량 · 10 할당수량
  const COL={rowId:0,location:2,skuId:3,grade:4,barcode:5,name:6,lpn:7,quantity:8,allocated:9};
  // 한 줄 = 한 행으로 복사된 경우: 열 위치를 고정해 읽습니다(상품명 7열, 수량 9열).
  function fixedLines(text){
    const out=[];let other=false;
    String(text).replace(/^\uFEFF/,'').split(/\r?\n/).forEach((line,i)=>{
      const c=line.split('\t').map(x=>x.replace(/^"+|"+$/g,'').trim());
      const hasBarcode=c.some((x,k)=>BARCODE.test(x)&&![c[k+1],c[k+2]].some(y=>y&&LOCATION.test(y)));
      if(c.length>=9&&BARCODE.test(c[COL.barcode])&&c[COL.name]&&!NUM.test(c[COL.name]))out.push({n:i+1,c});
      else if(hasBarcode)other=true;
    });
    return other?null:out;
  }
  function parseScreen(text){
    if(typeof text!=='string'||text.length>3000000)throw new Error('붙여넣은 내용이 너무 큽니다. 나누어 붙여넣으세요.');
    const fixed=fixedLines(text);
    return finish(fixed&&fixed.length?readFixed(fixed):readTokens(text));
  }
  function readFixed(lines){
    const rows=[],errors=[];let allocated=0;
    for(const {n,c} of lines){
      const q=c[COL.quantity],a=c[COL.allocated]||'';
      if(!NUM.test(q)){errors.push(n+'행: 9열(수량)이 숫자가 아닙니다 · '+clean(c[COL.name]));continue;}
      const quantity=Number(q.replace(/,/g,''));
      if(!Number.isSafeInteger(quantity)||quantity>10000000){errors.push(n+'행: 수량을 확인하세요.');continue;}
      if(NUM.test(a))allocated+=Number(a.replace(/,/g,''));
      rows.push({rowId:c[COL.rowId],location:c[COL.location],skuId:c[COL.skuId],grade:c[COL.grade],barcode:c[COL.barcode],name:clean(c[COL.name]),lpn:c[COL.lpn],quantity,line:n});
    }
    return {rows,errors,allocated,mode:'fixed'};
  }
  // 아이콘·드롭다운 때문에 한 행이 여러 줄로 쪼개져 복사된 경우에만 칸 순서로 읽습니다.
  function readTokens(text){
    const t=tokens(text),rows=[],errors=[];
    let prevEnd=-1,allocated=0;
    for(let b=0;b<t.length;b++){
      // 13자리 인벤토리 ID와 구분: 인벤토리 ID 뒤에는 유형·로케이션이 오고, 바코드 뒤에는 상품명이 옵니다.
      if(!BARCODE.test(t[b].v)||[t[b+1],t[b+2]].some(x=>x&&LOCATION.test(x.v)))continue;
      const line=t[b].n;
      // 왼쪽: [인벤토리 ID] [유형] [로케이션] [SKU ID] [SKU 등급] 바코드
      let k=b-1;const lo=prevEnd+1;
      let grade='',skuId='',location='',rowId='';
      if(k>=lo&&/^[A-Z]{1,2}$/.test(t[k].v)){grade=t[k].v;k--;}
      if(k>=lo&&/^\d+$/.test(t[k].v)){skuId=t[k].v;k--;}
      for(let j=k;j>=lo&&j>=b-6;j--)if(LOCATION.test(t[j].v)){location=t[j].v;k=j-1;break;}
      for(let j=k;j>=lo&&j>=b-8;j--)if(LONGID.test(t[j].v)){rowId=t[j].v;break;}
      // 오른쪽: 상품명 [LPN] 수량 할당수량
      const nameTok=t[b+1];
      if(!nameTok||NUM.test(nameTok.v)||BARCODE.test(nameTok.v)){errors.push(line+'행: 바코드 '+t[b].v+' 오른쪽에서 상품명을 찾지 못했습니다.');prevEnd=b;continue;}
      const nums=[];let j=b+2;
      while(j<t.length&&nums.length<3&&NUM.test(t[j].v)&&!BARCODE.test(t[j].v)){
        if(nums.length>=2&&t[j].n!==t[j-1].n)break; // 다음 행으로 넘어가지 않도록
        nums.push(t[j].v);j++;
      }
      prevEnd=j-1;
      let lpn='',qty=null,alloc=null;
      if(nums.length===3)[lpn,qty,alloc]=nums;
      else if(nums.length===2){if(nums[0].replace(/,/g,'').length>=8)[lpn,qty]=nums;else [qty,alloc]=nums;}
      else if(nums.length===1&&nums[0].replace(/,/g,'').length<8)qty=nums[0];
      if(qty===null){errors.push(line+'행: '+clean(nameTok.v)+' 의 수량을 찾지 못했습니다.');continue;}
      const quantity=Number(qty.replace(/,/g,''));
      if(!Number.isSafeInteger(quantity)||quantity>10000000){errors.push(line+'행: 수량을 확인하세요.');continue;}
      if(alloc!==null)allocated+=Number(alloc.replace(/,/g,''))||0;
      rows.push({rowId,location,skuId,grade,barcode:t[b].v,name:clean(nameTok.v),lpn,quantity,line});
    }
    return {rows,errors,allocated,mode:'tokens'};
  }
  function finish({rows:all,errors,allocated,mode}){
    const rows=[],seen=new Set();let duplicates=0;
    for(const r of all){
      const key=[r.rowId,r.location,r.skuId,r.barcode,r.lpn,r.quantity].join('|');
      if(r.rowId&&seen.has(key)){duplicates++;continue;}
      seen.add(key);rows.push(r);
    }
    if(duplicates)errors.push('똑같은 재고 행이 '+duplicates+'개 중복되어 있습니다. 같은 페이지를 두 번 붙여넣지 않았는지 확인하고 다시 붙여넣으세요.');
    if(!rows.length&&!errors.length)errors.push('붙여넣은 내용에서 재고 행을 찾지 못했습니다. 쿠팡 재고조회 화면의 표(인벤토리 ID~업체명)를 복사해 붙여넣으세요.');
    const text2=['인벤토리 ID\t로케이션\t상품 바코드\t상품명\t수량',...rows.map(r=>[r.rowId,r.location,r.barcode,r.name,r.quantity].join('\t'))].join('\n');
    const total=rows.reduce((n,r)=>n+r.quantity,0);
    return {text:text2,rows,rowCount:rows.length,total,allocated,errors,mode};
  }
  return {looksLikeScreen,parseScreen};
});
