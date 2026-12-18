'use strict'
let excelReady, importSession, comparePage, compareTicket=0
function ensure(test,msg){if(!test)throw Error(msg)}
function openExcel(){
    if(!excelReady)excelReady=new Promise((resolve,reject)=>{
        const script=document.createElement('script')
        script.src='/exceljs.min.js'
        script.onload=()=>resolve(window.ExcelJS)
        script.onerror=()=>{excelReady=null;reject(Error('无法加载 Excel 组件，请检查本地服务'))}
        document.head.append(script)
    })
    return excelReady
}
async function exportBook(file,title,values,template=false){
    const Excel=await openExcel()
    const book=new Excel.Workbook()
    book.creator='知序教务'
    const sheet=book.addWorksheet(title,{views:[{state:'frozen',xSplit:1,ySplit:1}]})
    sheet.addRows(values)
    const n=values[0].length
    for(let i=0;i<n;i++){
        const c=sheet.getColumn(i+1)
        c.width=Math.min(42,Math.max(14,...values.map(row=>String(row[i]??'').replace(/[^\x00-\xff]/g,'__').length+4)))
        if(i===0)c.numFmt='@'
    }
    sheet.eachRow((row,num)=>{
        row.height=num===1?30:22
        row.eachCell({includeEmpty:true},(cell,k)=>{
            const head=num===1
            const excluded=template&&cell.value==='未选'
            cell.alignment={horizontal:'center',vertical:'middle'}
            cell.font={name:'宋体',size:11,bold:head,color:{argb:head?'FFFFFFFF':excluded?'FF8593A9':'FF223854'}}
            cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:head?'FF335EDC':excluded?'FFE8ECF2':num%2?'FFF1F6FF':'FFFFFFFF'}}
            if(template&&!head&&k>3&&!excluded){
                cell.dataValidation={type:'whole',operator:'between',allowBlank:true,formulae:[0,100],showErrorMessage:true,error:'请输入 0 至 100 的整数'}
            }
        })
    })
    sheet.autoFilter={from:{row:1,column:1},to:{row:values.length,column:n}}
    download(file+'.xlsx',await book.xlsx.writeBuffer())
}
function parseCSV(raw){
    raw=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
    const sep=raw.split('\n',1)[0].includes('\t')?'\t':','
    let table=[],line=[],value='',inside=false,after=false
    for(let i=0;i<=raw.length;i++){
        const c=raw[i]??'\n'
        if(inside){
            if(c==='"'&&raw[i+1]==='"'){value+='"';i++}
            else if(c==='"'){inside=false;after=true}
            else value+=c
        }else if(c===sep||c==='\n'){
            line.push(value.trim())
            value='';after=false
            ensure(line.length<=64,'表格不能超过 64 列')
            if(c==='\n'){
                table.push(line);line=[]
                ensure(table.length<=2001,'行数过多，请移除多余空白行')
            }
        }else if(c==='"'&&!value&&!after)inside=true
        else{
            ensure(!after&&c!=='"','CSV 引号格式有误，请检查后重试')
            value+=c
        }
    }
    ensure(!inside,'CSV 存在未闭合的引号')
    return table
}
function limitWorkbook(bytes){
    const view=new DataView(bytes)
    const u=i=>view.getUint16(i,true),n=i=>view.getUint32(i,true)
    let end=bytes.byteLength-22
    while(end>=0&&end>bytes.byteLength-65558&&n(end)!==0x06054b50)end--
    const err='工作簿不完整或受到密码保护，请另存为标准 XLSX 文件'
    ensure(end>=0&&n(end)===0x06054b50&&u(end+10)<=1024,err)
    let size=0,off=n(end+16)
    for(let i=0;i<u(end+10);i++){
        ensure(off+46<=end&&n(off)===0x02014b50&&!(u(off+8)&1),err)
        size+=n(off+24)
        ensure(size<=24*1024*1024,'工作簿内容过大，请仅保留成绩表')
        off+=46+u(off+28)+u(off+30)+u(off+32)
    }
}
async function readScores(file){
    ensure(file&&file.size&&file.size<=5*1024*1024,'请选择不超过 5 MB 的非空表格')
    const bytes=await file.arrayBuffer()
    if(/\.xlsx$/i.test(file.name)){
        limitWorkbook(bytes)
        const Excel=await openExcel(), book=new Excel.Workbook()
        try{await book.xlsx.load(bytes,{ignoreNodes:['drawing','dataValidations','conditionalFormatting']})}
        catch{throw Error('Excel 文件无法解析，请另存为 .xlsx 或 UTF-8 CSV 后重试')}
        const sheet=book.worksheets.find(x=>x.state==='visible'||!x.state)
        ensure(sheet,'没有可见的工作表')
        const table=[]
        sheet.eachRow((row,r)=>{
            ensure(r<=2000&&row.cellCount<=64,'请仅保留成绩区域，最多 64 列、2000 行')
            const line=[]
            row.eachCell((cell,c)=>{
                const v=cell.value
                if(typeof v==='number'||typeof v==='string')line[c-1]=String(v).trim()
                else if(v?.richText)line[c-1]=v.richText.map(t=>t.text).join('').trim()
                else if(v!=null)throw Error(`${cell.address} 含公式或非文本、非数值内容，请先粘贴为值`)
            })
            table[r-1]=line
        })
        return {label:sheet.name,table}
    }
    ensure(/\.(csv|tsv)$/i.test(file.name),'请选择 .xlsx、.csv 或 .tsv 文件')
    let text
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
    catch{text=new TextDecoder('gb18030',{fatal:true}).decode(bytes)}
    return {label:'文本表格',table:parseCSV(text)}
}
function inspectScores(table,students,courses,overwrite,enroll){
    const index=table.findIndex(row=>row?.some(Boolean))
    ensure(index>=0,'表格中没有数据')
    const headers=Array.from(table[index],v=>v?.trim()||'')
    const key=headers.indexOf('学号'),who=headers.indexOf('姓名')
    ensure(key>=0&&headers.lastIndexOf('学号')===key,'表头需要有且仅有一个「学号」列')
    const mapped=new Map(),used=new Set()
    const info=['姓名','班级','性别','均分','平均分','平均成绩','总分','排名','名次','综合名次','学号','考试名称','时间','序号']
    headers.forEach((s,i)=>{
        if(!s||info.includes(s))return
        const code=s.match(/^\[([\w-]+)\]/)?.[1]
        const matches=courses.map((c,k)=>({c,k})).filter(({c})=>code?c.id===code:c.name===s||c.id===s)
        ensure(matches.length===1,`无法确定「${s}」对应的课程，请用模板中的课程编号`)
        const k=matches[0].k
        ensure(!used.has(k),`课程「${s}」出现了两次`)
        mapped.set(i,k)
        used.add(k)
    })
    ensure(mapped.size,'没有找到可导入的课程列')
    const byId=new Map(students.map(a=>[a.id,a]))
    const seen=new Set(),issues=[],changes=[]
    let skipped=0,lines=0,updated=0,added=0
    table.forEach((line,r)=>{
        if(r<=index||!line?.some(Boolean))return
        lines++
        const id=line[key]??'',a=byId.get(id)
        const issue=note=>issues.push([r+1,id,note])
        if(!id)return issue('缺少学号')
        if(seen.has(id))return issue('学号重复')
        seen.add(id)
        if(!a)return issue('学号不在当前班级范围内')
        if(who>=0&&line[who]&&a.name!==line[who])return issue(`姓名与名单不符，名单中为 ${a.name||'未填写'}`)
        if(line.some((v,i)=>v&&!headers[i]))return issue('存在没有表头的数据列')
        for(const [i,k] of mapped){
            const v=line[i]??'',c=courses[k],old=a.scores[k]
            if(['','未选','未选课','未录','待录入','未录入','待录','—','-'].includes(v))continue
            if(!/^\d{1,3}(?:\.0+)?$/.test(v)||+v>100){issue(`${c.name} 的「${v.slice(0,32)}」不是 0–100 的整数`);continue}
            if(+v===old)continue
            if((old>=0&&!overwrite)||(old===-2&&!enroll)){skipped++;continue}
            if(old>=0)updated++
            if(old===-2)added++
            changes.push({id,name:a.name,course:c.name,code:c.id,old,score:+v})
        }
    })
    ensure(lines>0,'表头下方没有学生数据')
    return {issues,changes,skipped,lines,updated,added}
}


function templateFile(){
    ensure(rows.length&&cs.length,'请先添加学生与课程')
    const keys=indexes()
    const data=[['学号','姓名','班级',...keys.map(k=>`[${cs[k].id}] ${cs[k].name}`)],...rows.map(a=>[a.id,a.name,a.room,...keys.map(k=>a.scores[k]===-2?'未选':'')])]
    return exportBook('成绩录入模板','成绩录入',data,true)
}
function importDialog(){
    if(draft.size)return toast('请先保存表格中的修改，再导入文件')
    if(!rows.length||!cs.length)return toast('请先添加学生与课程')
    const session={data:null,preview:null,key:lib,rev:rev(),serial:0}
    importSession=session
    popup('从表格导入成绩',`<div class="importTop"><span>${libs[lib]} · ${room(scope??'全部班级')} · ${rows.length} 名学生</span>${b('template','下载 Excel 模板','export','mini')}</div>
        <label class="dropfile" id="dropfile">${icon('upload',26)}<strong id="fileLabel">选择表格，或拖放文件到这里</strong><span id="sheetLabel">XLSX / CSV / TSV · 最大 5 MB · 读取首张可见工作表</span>
        <input type="file" id="scoreFile" accept=".xlsx,.csv,.tsv" aria-label="选择成绩文件"></label>
        <div class="importModes"><label><input type="checkbox" id="overwrite">允许更新已有分数</label><label><input type="checkbox" id="autoEnroll">允许为未选课学生选课</label></div>
        <div id="preview">${help('首行需有学号，课程列用课程名或编号。模板按当前班级和所选课程生成，导入按文件表头匹配所有课程。空白格保留原值。')}</div>`,()=>{
            const v=session.preview
            if(session.key!==lib||session.rev!==rev())throw Error('数据已更新，请重新导入')
            if(!v||v.issues.length||!v.changes.length)return
            return save('导入表格成绩',v.changes.map(x=>['score',x.id,x.code,x.score]))
        },'确认导入',true)
    modal.classList.add('gradeImport')
    modal.querySelector('[type=submit]').disabled=true
    const drop=$('#dropfile')
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
    drop.ondragleave=()=>drop.classList.remove('over')
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');readImport(e.dataTransfer.files[0])}
    $('#scoreFile').onchange=e=>{readImport(e.target.files[0]);e.target.value=''}
    $('#overwrite').onchange=$('#autoEnroll').onchange=previewImport
}
async function readImport(file){
    if(!file)return
    const s=importSession,ticket=++s.serial
    s.data=null;s.preview=null
    modal.querySelector('[type=submit]').textContent='确认导入'
    $('#err').textContent=''
    $('#fileLabel').textContent=file.name
    $('#sheetLabel').textContent='正在读取表格…'
    $('#preview').innerHTML=''
    modal.querySelector('[type=submit]').disabled=true
    try{
        const data=await readScores(file)
        if(s!==importSession||ticket!==s.serial||!$('#scoreFile'))return
        s.data=data
        $('#sheetLabel').textContent=`${data.label} · 点击更换文件`
        previewImport()
    }catch(e){
        if(s!==importSession||ticket!==s.serial||!$('#scoreFile'))return
        $('#sheetLabel').textContent='读取失败，请重新选择文件'
        message(e.message)
    }
}
function previewImport(){
    const s=importSession,btn=modal.querySelector('[type=submit]')
    s.preview=null;btn.disabled=true
    if(!s.data)return
    $('#err').textContent=''
    $('#preview').innerHTML=''
    try{
        const out=inspectScores(s.data.table,rows,cs,$('#overwrite').checked,$('#autoEnroll').checked)
        const {issues,changes,skipped,lines,updated,added}=out
        s.preview=out
        const table=issues.length?matrix(['文件行','学号','需要修正'],issues.slice(0,50).map(r=>tr(r.map(esc))).join('')):
            changes.length?matrix(['学生','课程','原成绩','导入后','操作'],changes.slice(0,100).map(x=>tr([esc(x.name)+' · '+x.id,esc(x.course),score(x.old),score(x.score),x.old===-2?tag('选课并录入','orange'):x.old>=0?tag('更新','orange'):tag('补录','green')])).join('')):''
        $('#preview').innerHTML=`<div class="importStats">读取 ${lines} 人 · 待写入 <b>${changes.length}</b> 条 · 更新 ${updated} 条 · 新增选课 ${added} 条 · 跳过 ${skipped} 条</div>`+
          (issues.length?`<div class="bad">共 ${issues.length} 处错误，请修正后重新选择文件。${issues.length>50?'仅展示前 50 处。':''}</div>`:
          !changes.length?help('没有可写入的变化。默认只补录空缺，已录和未选课的分数会跳过。'):changes.length>100?help('预览前 100 条修改，确认后导入全部变化。'):'')+table
        btn.disabled=!!issues.length||!changes.length
        btn.textContent=issues.length||!changes.length?'确认导入':`确认导入 ${changes.length} 条`
    }catch(e){message(e.message)}
}

// 成绩与排名来自 C 后端。综合比较只采用两次选课编号集合一致的学生。
function diffRows(left,right,course,scope){
    const roster=exam=>new Map(exam.students.filter(a=>scope===null||scope===a.room).map(a=>[a.id,a]))
    const l=roster(left),r=roster(right)
    const ids=new Set([...r.keys(),...l.keys()])
    const li=left.courses.findIndex(c=>c.id===course),ri=right.courses.findIndex(c=>c.id===course)
    const keys=(a,exam)=>exam.courses.filter((c,k)=>a.scores[k]!==-2).map(c=>c.id).sort().join('|')
    const value=(a,k)=>!a?-3:!course?a.avg:k<0?-3:a.scores[k]
    return [...ids].map(id=>{
        const a=l.get(id),z=r.get(id),who=z||a
        const from=value(a,li),to=value(z,ri)
        let reason=''
        if(!a||!z)reason=!a?'基准名单中无此人':'对照名单中无此人'
        else if(a.name&&z.name&&a.name!==z.name)reason='同学号姓名不同'
        else if(!course&&keys(a,left)!==keys(z,right))reason='两次选课不同'
        else if(from===-2||to===-2||(!course&&(!a.enrolled||!z.enrolled)))reason='未选课'
        else if(from<0||to<0)reason='成绩未录齐'
        const change=reason?null:+(to-from).toFixed(2)
        const before=a?.ranks[course?li+1:0],after=z?.ranks[course?ri+1:0]
        return {id,name:who.name,room:who.room,from,to,change,reason,before,after,rank:reason||!before||!after?null:before-after}
    })
}
function compareInit(){
    comparePage=null
    const choices=d.timeline.slice().reverse()
    if(choices.length<2)return `<section class="card compareEmpty">${empty('归档一次考试后，即可与本次成绩进行对比。')}${b('nav','前往考试档案','calendar','primary','exams')}</section>`
    const options=id=>choices.map(x=>option(x.id,x.id?x.title+' · '+x.day:'本次考试',id)).join('')
    comparePage={which:'all',q:'',sort:'desc',part:1,course:'',data:new Map([[0,d]])}
    const saved=resumeView?.compare
    if(saved && [saved.from,saved.to].every(id=>choices.some(c=>c.id===id))){
        comparePage.restore=saved
        comparePage.course=saved.course
        comparePage.which=saved.which
        comparePage.sort=saved.order
    }
    return `<div class="card compareControls"><div><small>基准考试</small>${select('baseline',options(choices[1].id),'','calendar','基准考试')}</div>
        ${b('flip','','switch','square','','交换考试')}
        <div><small>对照考试</small>${select('targetExam',options(0),'','calendar','对照考试')}</div>
        <div><small>比较科目</small>${select('comparisonCourse',option('','综合均分',''),'','book','比较科目')}</div></div>
        <div id="differences"></div>`
}
async function refreshComparison(){
    const box=$('#differences')
    const button=$('[data-act="exportComparison"]')
    if(button)button.disabled=true
    if(!box)return
    const s=comparePage,t=++compareTicket
    const restore=s.restore
    if(restore){
        $('#baseline').value=restore.from
        $('#targetExam').value=restore.to
        delete s.restore
    }
    const a=+$('#baseline').value,z=+$('#targetExam').value
    rememberView()
    s.list=null
    if(a===z){box.innerHTML=`<section class="card">${empty('请选取两次不同的考试')}</section>`;return}
    const fetchExam=async id=>{
        if(!s.data.has(id))s.data.set(id,await api('past',[rev(),id,scopeParam()].join('\n')))
        return s.data.get(id)
    }
    box.innerHTML=empty('正在读取两次考试的成绩…')
    try{
        const [left,right]=await Promise.all([fetchExam(a),fetchExam(z)])
        if(t!==compareTicket||!box.isConnected)return
        const available=right.courses.filter(c=>left.courses.some(k=>k.id===c.id))
        if(!available.some(c=>c.id===s.course))s.course=''
        const picker=$('#comparisonCourse')
        picker.innerHTML=option('','综合均分',s.course)+available.map(c=>option(c.id,c.name,s.course)).join('')
        s.label=picker.selectedOptions[0].textContent
        s.left=$('#baseline').selectedOptions[0].textContent
        s.right=$('#targetExam').selectedOptions[0].textContent
        s.part=1;s.q='';s.which='all';s.sort='desc'
        s.list=diffRows(left,right,s.course,scope)
        box.innerHTML=`<div id="compareSummary"></div>
        <section class="card diffCard"><div class="cardhead tools"><h2>学生成绩变化</h2>
        <div class="actions"><label class="field">${icon('search',16)}<input type="search" id="diffQuery" placeholder="搜索姓名或学号" aria-label="搜索对比名单"></label>
        ${select('diffOrder',[['desc','进步最多'],['asc','退步最多'],['rank','名次上升最多'],['id','按学号']].map(([x,y])=>option(x,y,'desc')).join(''),'tiny','','排序方式')}</div></div>
        <div id="diffTable"></div>${help('变化值为对照考试减去基准考试。名次按各次考试的参排名单计算，正数代表上升。综合均分只比较选课相同且两次录齐的记录。')}</section>`
        if(restore)$('#diffOrder').value=s.sort=restore.order
        changeDiffFilter(restore?.which||'all')
    }catch(e){if(box.isConnected&&t===compareTicket)box.innerHTML=empty(esc(e.message))}
}
function diffFilter(a,key){
    return key==='all'||(key==='up'?a.change>0:key==='down'?a.change<0:key==='same'?a.change===0:!!a.reason)
}
function changeDiffFilter(key){
    const s=comparePage
    s.which=key;s.part=1
    $('#compareSummary').innerHTML=[['all','名单总数','users',0],['up','成绩上升','up',2],['same','成绩持平','bars',1],['down','成绩下降','fall',4],['other','暂不可比','clock',3]].map(([id,label,ic,color])=>{
        let count=s.list.filter(a=>diffFilter(a,id)).length
        return `<button class="card ${key===id?'chosen':''}" aria-pressed="${key===id}" data-act="diffFilter" data-id="${id}">${sectionIcon(ic,color)}<div>${label}<strong>${count}<small>人</small></strong></div></button>`
    }).join('')
    drawDiffTable()
}
function signNumber(x){return x==null?'—':(x>0?'+':'')+x}
function drawDiffTable(){
    rememberView()
    const s=comparePage,partSize=12
    const list=s.list.filter(a=>diffFilter(a,s.which)&&match(a,s.q))
    const byId=(a,b)=>a.id.localeCompare(b.id,'zh-CN',{numeric:true})
    list.sort((a,b)=>{
        if(s.sort==='id')return byId(a,b)
        const key=s.sort==='rank'?'rank':'change'
        if(a[key]==null||b[key]==null)return (a[key]==null)-(b[key]==null)||byId(a,b)
        return (b[key]-a[key])*(s.sort==='asc'?-1:1)||byId(a,b)
    })
    s.visible=list
    $('[data-act="exportComparison"]').disabled=!list.length
    const last=Math.ceil(list.length/partSize)||1
    s.part=Math.min(last,Math.max(1,s.part))
    const part=list.slice((s.part-1)*partSize,s.part*partSize)
    const max=Math.max(1,...s.list.map(x=>Math.abs(x.change||0)))
    const fmtMark=x=>fmt(x,s.course?0:2)
    const table=part.length?matrix(['学生','学号','班级','基准分数','对照分数','分数变化','名次变化'],part.map(a=>{
        const dir=a.change>0?'gain':a.change<0?'loss':'even'
        const current=find(a.id)
        const who=current&&current.name===a.name&&rows.includes(current)?name(current):esc(a.name||'未填写')
        const delta=a.reason?tag(a.reason):`<div class="diffBar ${dir}"><span><i style="width:${Math.abs(a.change)/max*50}%"></i></span><b>${signNumber(a.change)}</b></div>`
        const rank=a.rank==null?'—':`<span title="${a.before} → ${a.after}" class="${a.rank>0?'great':a.rank<0?'bad':''}">${signNumber(a.rank)}</span>`
        return tr([who,a.id,room(a.room),fmtMark(a.from),fmtMark(a.to),delta,rank])
    }).join('')):empty('没有符合筛选条件的学生')
    $('#diffTable').innerHTML=table+`<div class="pager"><span>共 ${list.length} 人</span>${b('diffPrev','','left','mini','','上一页')}<b>${s.part} / ${last}</b>${b('diffNext','','right','mini','','下一页')}</div>`
    $('[data-act="diffPrev"]').disabled=s.part<=1
    $('[data-act="diffNext"]').disabled=s.part>=last
}
function exportComparison(){
    const s=comparePage
    ensure(s?.list&&s.visible.length,'没有可导出的对比数据')
    const value=x=>x<0?'—':Number(x.toFixed(2))
    return exportBook('考试对比-'+libs[lib],'考试对比',[['学号','姓名','班级','比较科目',s.left,s.right,'分数变化','基准名次','对照名次','名次变化','备注'],...s.visible.map(a=>[a.id,a.name,a.room,s.label,value(a.from),value(a.to),a.change??'—',a.before||'—',a.after||'—',a.rank??'—',a.reason])])
}
const workflowActions={
    template:templateFile,importScores:importDialog,exportComparison,
    flip:()=>{
        const l=$('#baseline'),r=$('#targetExam'),old=l.value
        l.value=r.value;r.value=old
        return refreshComparison()
    },
    diffFilter:changeDiffFilter,
    diffPrev:()=>{comparePage.part--;drawDiffTable()},
    diffNext:()=>{comparePage.part++;drawDiffTable()}
}


