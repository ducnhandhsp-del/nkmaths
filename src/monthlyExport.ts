import publication,{type Sheet} from '../functions/src/shared/monthlyPublication'
import {formatDate} from './helpers'

const width=1080,height=1528,pad=74,right=width-pad,bottom=height-130
const ink='#172e4b',blue='#214e93',muted='#49617c'
const font=(size:number,bold=false)=>(bold?'bold ':'')+size+'px Arial, sans-serif'
const size=26
const day=(text:string)=>formatDate(text)
const previous=(month:string)=>new Date(Date.parse(month+'-01')-86400000).toISOString().slice(0,7)
function wrap(c:CanvasRenderingContext2D,text:string,limit:number) {
  const lines:string[]=[]
  for(const paragraph of text.replace(/\r/g,'').split('\n')){
    let line=''
    for(const word of paragraph.split(/\s+/)){
      const joined=line?line+' '+word:word
      if(c.measureText(joined).width<=limit){line=joined;continue}
      if(line)lines.push(line)
      line=''
      for(const char of word){
        if(c.measureText(line+char).width>limit){lines.push(line);line=''}
        line+=char
      }
    }
    lines.push(line)
  }
  return lines
}
function pages(sheet:Sheet,internal:boolean){
  const canvases:HTMLCanvasElement[]=[]
  let ctx:CanvasRenderingContext2D,y=0
  const label=publication.monthLabel(sheet.month)
  function draw(text:string,x:number,top:number,px=size,bold=false,color=ink,align:CanvasTextAlign='left'){
    ctx.font=font(px,bold);ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(text,x,top)
  }
  function rect(x:number,top:number,w:number,h:number,color:string){ctx.fillStyle=color;ctx.fillRect(x,top,w,h)}
  function lines(text:string,w:number,px=size,bold=false){ctx.font=font(px,bold);return wrap(ctx,text,w)}
  function page(){
    if(canvases.length>=14)throw Error('Nội dung vượt giới hạn số trang. Hãy rút ngắn lời nhắn.')
    const canvas=document.createElement('canvas')
    canvas.width=width;canvas.height=height
    const context=canvas.getContext('2d')
    if(!context)throw Error('Trình duyệt không tạo được trang.')
    ctx=context;ctx.textBaseline='top';canvases.push(canvas)
    rect(0,0,width,height,'#fff')
    rect(pad,pad,right-pad,5,blue)
    draw('LỚP TOÁN NK',pad,99,24,true,blue)
    draw(internal?'TÀI LIỆU NỘI BỘ  ·  PDF LỚP':'THÁNG '+label,right,99,22,true,muted,'right')
    draw('Phiếu theo dõi học tập tháng '+label,pad,148,40,true)
    y=218
    for(const line of lines(sheet.name+'  ·  Lớp '+sheet.classId,right-pad,30,true)){
      draw(line,pad,y,30,true);y+=41
    }
    y+=18
  }
  function ensure(required:number){if(y+required>bottom)page()}
  function paragraph(title:string,text:string){
    if(!text.trim())return
    const body=lines(text,right-pad)
    ensure(78+Math.min(2,body.length)*38)
    y+=18;draw(title,pad,y,28,true,blue);y+=50
    for(const line of body){
      if(y+38>bottom){page();draw(title+' (tiếp)',pad,y,26,true,blue);y+=48}
      draw(line,pad,y);y+=38
    }
    y+=8
  }
  page()
  const parts=sheet.periods
  const lastDay=new Date(Date.parse(sheet.month+'-01')+32*86400000).toISOString().slice(0,7)+'-01'
  if(parts.length!==1||parts[0].start!==sheet.month+'-01'||Date.parse(parts[0].end)+86400000!==Date.parse(lastDay))
    paragraph('Khoảng thời gian học',parts.map(p=>day(p.start)+' – '+day(p.end)).join(', '))
  const widths=[310,166,166,290]
  function tableRow(values:string[],header=false,progress=false){
    const cells=values.map((v,i)=>lines(v,widths[i]-28,24,header||i===2))
    const h=32*Math.max(...cells.map(c=>c.length))+26
    if(y+h>bottom&&!header){page();heading()}
    if(header)rect(pad,y,right-pad,h,'#e9f0fa')
    let x=pad
    cells.forEach((cell,i)=>{
      cell.forEach((v,j)=>draw(v,i?x+widths[i]-14:x+14,y+14+j*32,24,header||i===2,
        progress&&i===3?'#067654':header?blue:ink,i?'right':'left'))
      x+=widths[i]
    })
    y+=h;rect(pad,y-1,right-pad,1,'#ced8e4')
  }
  function heading(){tableRow(['Tiêu chí',publication.monthLabel(previous(sheet.month)),label,'Thay đổi'],true)}
  ensure(210);heading()
  for(const m of sheet.metrics)tableRow([m.label,m.before,m.current,m.change],false,m.highlight)
  paragraph('Kiến thức cần củng cố',sheet.topics.map(t=>'• '+t).join('\n'))
  paragraph('Nhận xét của giáo viên',sheet.comment)
  paragraph('Hướng hỗ trợ tháng tới',sheet.nextMonthPlan)
  canvases.forEach((canvas,i)=>{
    ctx=canvas.getContext('2d')!
    rect(pad,bottom+14,right-pad,1,'#ced8e4')
    draw('LỚP TOÁN NK   /   '+label+'   /   Phiên bản '+sheet.number,pad,bottom+31,21,false,muted)
    draw('Trang '+(i+1)+' / '+canvases.length,right,bottom+31,21,true,muted,'right')
  })
  return canvases
}
function encodePage(canvas:HTMLCanvasElement,type:string){
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Không tạo được tệp.')),type,0.96))
}

// PDF 1.4, one opaque JPEG per A4 page. Only fixed commands and image bytes enter the stream.
function pdf(images:Blob[]){
  const parts:BlobPart[]=[],offsets:number[]=[0]
  let length=0
  function add(p:string|Blob){parts.push(p);length+=typeof p==='string'?p.length:p.size}
  function obj(n:number,s:string){offsets[n]=length;add(n+' 0 obj\n'+s+'\nendobj\n')}
  add('%PDF-1.4\n')
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>')
  obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>')
  images.forEach((image,i)=>{
    const n=3+i*3
    obj(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /P '+(n+2)+' 0 R >> >> /Contents '+(n+1)+' 0 R >>')
    const paint='q 595.28 0 0 841.89 0 0 cm /P Do Q\n'
    obj(n+1,'<< /Length '+paint.length+' >>\nstream\n'+paint+'endstream')
    offsets[n+2]=length
    add((n+2)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.size+' >>\nstream\n')
    add(image);add('\nendstream\nendobj\n')
  })
  const start=length
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
  for(const n of offsets.slice(1))add(String(n).padStart(10,'0')+' 00000 n \n')
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
  return new Blob(parts,{type:'application/pdf'})
}
export async function exportReports(sheets:Sheet[],kind:'png'|'pdf'|'batch') {
  if(!sheets.length||kind!=='batch'&&sheets.length!==1)throw Error('Phạm vi xuất không hợp lệ.')
  await document.fonts.ready
  if(!document.fonts.check(font(size),'Tiếng Việt')||!document.fonts.check(font(30,true),'Điểm'))throw Error('Chưa tải được phông chữ.')
  const images:Blob[]=[]
  let file:Blob|undefined
  for(const sheet of sheets){
    const list=pages(sheet,kind==='batch')
    if(kind==='png'){
      const canvas=document.createElement('canvas')
      canvas.width=width;canvas.height=height*list.length
      const c=canvas.getContext('2d')
      if(!c)throw Error('Không tạo được ảnh.')
      list.forEach((item,i)=>c.drawImage(item,0,height*i))
      file=await encodePage(canvas,'image/png')
      canvas.width=0
    }else for(const item of list)images.push(await encodePage(item,'image/jpeg'))
    list.forEach(item=>item.width=0)
  }
  const s=sheets[0]
  const name='NK_'+s.month+'_'+s.classId+(kind==='batch'?'_noi_bo':'_'+s.studentId+'_v'+s.number)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file||pdf(images))
  a.download=name.replace(/[^\p{L}\p{N}_-]/gu,'_')+(kind==='png'?'.png':'.pdf')
  document.body.append(a);a.click();a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
