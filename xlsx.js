/* Minimal dependency-free XLSX writer. Text is always inline (never formulas).
   Scores are numeric cells with built-in format 0.00. ZIP is stored, CRC32 validated. */
(function(global){
  "use strict";
  const enc=new TextEncoder();
  const esc=v=>String(v??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
  function crc32(bytes){let c=0xffffffff; for(const v of bytes){c^=v;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
  function le(n,bytes){const b=new Uint8Array(bytes);let x=n>>>0;for(let i=0;i<bytes;i++){b[i]=x&255;x>>>=8;}return b;}
  function cat(parts){const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let k=0;for(const b of parts){out.set(b,k);k+=b.length;}return out;}
  function zip(files){const locals=[],centers=[];let offset=0;
    for(const [name,value] of Object.entries(files)){
      const f=enc.encode(name),v=enc.encode(value),c=crc32(v),len=v.length;
      const local=cat([le(0x04034b50,4),le(20,2),le(0x0800,2),le(0,2),le(0,2),le(33,2),le(c,4),le(len,4),le(len,4),le(f.length,2),le(0,2),f,v]);
      locals.push(local);centers.push(cat([le(0x02014b50,4),le(20,2),le(20,2),le(0x0800,2),le(0,2),le(0,2),le(33,2),le(c,4),le(len,4),le(len,4),le(f.length,2),le(0,2),le(0,2),le(0,2),le(0,2),le(0,4),le(offset,4),f]));offset+=local.length;
    }
    const c=cat(centers),n=centers.length;
    return cat([...locals,c,le(0x06054b50,4),le(0,2),le(0,2),le(n,2),le(n,2),le(c.length,4),le(offset,4),le(0,2)]);
  }
  const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const sheetns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relns='http://schemas.openxmlformats.org/package/2006/relationships';
  const offns='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  function col(n){let s="";for(n++;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
  function formatTime(v){if(!v)return "";return new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'medium',hour12:false}).format(new Date(v));}
  function gradebook(rows){
    const headers=["STT","Họ và tên","Mã học viên","Email","Quyền dự thi","Trạng thái","Bắt đầu (GMT+7)","Hết hạn (GMT+7)","Nộp bài (GMT+7)","Đã trả lời","Số câu đúng","Điểm / 10","Hình thức nộp"];
    const labels={not_started:"Chưa thi",active:"Đang thi",submitted:"Đã nộp"};
    const data=[headers,...rows.map((r,i)=>[i+1,r.name,r.code,r.email,r.active?"Cho phép":"Khóa",labels[r.status]||r.status,formatTime(r.started_at),formatTime(r.deadline),formatTime(r.submitted_at),r.answered??null,r.correct_count??null,r.score==null?null:Number(r.score),r.submit_reason==='timeout'?'Hết giờ':r.submit_reason==='manual'?'Chủ động nộp':''])];
    const xml=data.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>{
      const ref=col(j)+(i+1),style=i===0?' s="1"':j===11?' s="2"':'';
      if(v===null||v===undefined)return '<c r="'+ref+'"'+style+'/>';
      if(typeof v==='number'&&Number.isFinite(v))return '<c r="'+ref+'"'+style+'><v>'+v+'</v></c>';
      return '<c r="'+ref+'" t="inlineStr"'+style+'><is><t xml:space="preserve">'+esc(v)+'</t></is></c>';
    }).join('')+'</row>').join('');
    const end=col(headers.length-1)+data.length;
    const files={
      '[Content_Types].xml':decl+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      '_rels/.rels':decl+'<Relationships xmlns="'+relns+'"><Relationship Id="rId1" Type="'+offns+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':decl+'<workbook xmlns="'+sheetns+'" xmlns:r="'+offns+'"><sheets><sheet name="Bảng điểm" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':decl+'<Relationships xmlns="'+relns+'"><Relationship Id="rId1" Type="'+offns+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+offns+'/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml':decl+'<styleSheet xmlns="'+sheetns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF073489"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      'xl/worksheets/sheet1.xml':decl+'<worksheet xmlns="'+sheetns+'"><dimension ref="A1:'+end+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+[7,25,17,34,15,16,23,23,23,13,13,14,20].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+xml+'</sheetData><autoFilter ref="A1:'+end+'"/></worksheet>'
    };
    return zip(files);
  }
  global.TLU_XLSX={gradebook};
})(globalThis);
