'use strict'
let trendCourse='', archiveView, profileId, profileTicket=0
Object.assign(paths,{
    archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
    trendUp:'M4 17 11 10l4 4 6-8m-6 0h6v6',
    report:'M6 3h8l5 5v13H5V3zM13 3v6h6M9 13h6m-6 4h6',
    up:'M5 12l7-7 7 7m-7-7v14',fall:'M5 12l7 7 7-7m-7 7V5',
    code:'M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18',
    globe:'M22 12a10 10 0 11-20 0 10 10 0 1120 0M2 12h20M12 2c-6 6-6 14 0 20 6-6 6-14 0-20',
    clock:'M22 12a10 10 0 11-20 0 10 10 0 1120 0M12 6v6l4 2',
    formula:'M4 16h4l3 4 4-16h6M16 12l5 6m0-6-5 6',
    target:'M21 12a9 9 0 11-9-9M16 12a4 4 0 11-4-4m0 4 8-8m-3-1v4h4',
    network:'M9 3h6v6H9zM2 16h6v5H2zM16 16h6v5h-6zM12 9v4m-7 3v-3h14v3',
    list:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1'
})

function scopeParam(){return scope===null?'':'@'+scope}
function previous(){return d.timeline.at(-2)}
function getPoints(id='',course=''){
    return api('trend',[rev(),scopeParam(),id,course].join('\n'))
}
function sectionIcon(ic,i){
    return `<span class="tile tile${i%6}">${icon(ic,19)}</span>`
}
function changeLabel(value,old,unit=''){
    if(old==null||value<0||old<0)return '<span class="less">暂无对比数据</span>'
    const x=+(value-old).toFixed(1)
    let label=x===0?'持平':icon(x>0?'up':'fall',13)+Math.abs(x).toFixed(1)+unit
    return `<span class="delta ${x===0?'flat':x>0?'rise':'drop'}">${label}</span><span class="less">较上次</span>`
}
function overviewCards(){
    const s=d.s,prev=previous()
    const count=scope===null?`${d.rooms.filter(r=>r.name).length} 个班级`:`已录齐 ${rows.filter(a=>a.avg>=0).length} 人`
    const good=s.count?100*s.good/s.count:-1
    const cards=[
        ['users','学生总数',rows.length,'人','student',`${count} <i></i> ${cs.length} 门课程`],
        ['trendUp','平均成绩',fmt(s.avg),'分','analysis',prev?changeLabel(s.avg,prev.avg,' 分'):`已录 ${s.count} 条`],
        ['pass','及格率',fmt(s.rate),'%','analysis',prev?changeLabel(s.rate,prev.rate,' 个百分点'):`及格 ${s.pass} 条`],
        ['award','优秀率',fmt(good),'%','rank',prev?changeLabel(good,prev.excellent,' 个百分点'):`优秀 ${s.good} 条`]
    ]
    return `<div class="metrics">${cards.map(([ic,t,v,u,to,sub],i)=>`
    <button class="card metric metric${i}" data-act="nav" data-id="${to}" title="${i&&prev?'参考考试 · '+esc(prev.title):t}">
        ${sectionIcon(ic,i)}<div>${t}</div><strong>${v}<small>${v==='—'?'':u}</small></strong>
        <div class="hint">${sub}</div></button>`).join('')}</div>`
}
function trendOptions(sel,includeAll=false){
    return (includeAll?option('','综合均分',sel):'')+cs.map(c=>option(c.id,c.name,sel)).join('')
}
function homeOverview(){
    if(!cs.some(c=>c.id===trendCourse))trendCourse=cs[0]?.id||''
    const trend=d.timeline.length>=2&&cs.length
    const chartsHtml=trend?`<div class="charts homecharts">
        <section class="card chart"><div class="cardhead"><h2>平均分趋势</h2>
        ${select('trendCourse',trendOptions(trendCourse),'tiny','','对比课程')}</div>
        <div id="lineChart"></div></section>
        <section class="card chart"><div class="cardhead"><h2>成绩分布</h2>${select('segment',courses(segment),'tiny','','分布课程')}</div><div id="donut">${donut()}</div></section></div>`:charts()
    return overviewCards()+chartsHtml+quickWork()
}
function quickWork(){
    if(!cs.length||!d.students.length)return `<section class="card starter"><div><h2>建立第一份成绩表</h2><p>先添加课程，再从 Excel 批量粘贴学生名单。创建学生时可以同时选课。</p></div><div class="actions">${b('course','新增课程','plus')}${b('paste','导入学生','upload','primary')}</div></section>`
    const ordered=cs.map((c,i)=>({c,i})).sort((a,b)=>b.c.s.missing-a.c.s.missing).slice(0,5)
    return `<div class="workgrid"><section class="card progressList"><div class="cardhead"><h2>课程录入进度</h2>${b('nav','全部课程 '+icon('arrow',14),'','link','course')}</div>
    ${matrix(['课程名称','已录 / 选课','录入进度','操作'],ordered.map(({c,i})=>{
        const done=c.s.enrolled?c.s.count/c.s.enrolled*100:0
        return tr([`<div class="subjectCell">${sectionIcon(['code','formula','network','globe','target','book'][i%6],i)}<b title="${esc(c.name)}">${esc(c.name)}</b></div>`,`${c.s.count} <span class="less">/ ${c.s.enrolled}</span>`,`<div class="meter"><div><i class="${done===100?'full':''}" style="width:${done}%"></i></div>${c.s.enrolled?pct(done,0):'—'}</div>`,
        c.s.missing?link('fillMissing','补录',i):link('entry','查看',i)])
    }).join(''))}</section><section class="card tasks"><div class="cardhead"><h2>待办事项</h2>${b('nav','查看预警 '+icon('arrow',14),'','link','warn')}</div>${todosList()}</section></div>`
}
function todosList(){
    const pending=rows.filter(missing).length, risk=rows.filter(fail).length
    const noClass=d.students.filter(a=>!a.room).length
    const items=[
        ['edit',3,'成绩待录入',`${pending} 人还有 ${d.s.missing} 条成绩待录`,d.s.missing,'missing'],
        ['warn',4,'不及格跟进',`${risk} 人有 ${d.s.count-d.s.pass} 条不及格成绩`,risk,'fail'],
        ['users',1,'未分班学生',`全库 ${noClass} 名学生待分配班级`,noClass,'unassigned'],
        ['book',0,'学生未选课','在学生名单中核对选课情况',rows.filter(a=>!a.enrolled).length,'none']
    ]
    const total=d.s.enrolled?d.s.count/d.s.enrolled*100:0
    return `<div class="taskList">${items.filter(v=>v[4]).map(([ic,i,t,sub,n,key])=>`<button data-act="todo" data-id="${key}">${sectionIcon(ic,i)}<div><strong>${t}</strong><span>${sub}</span></div><b>${n}</b>${icon('right',15)}</button>`).join('')||empty('目前没有待处理事项')}</div>
        <div class="completion"><div><span>总录入进度</span><b>${d.s.enrolled?pct(total):'—'}</b></div><div class="track"><i style="width:${total}%"></i></div><span>${d.s.count} / ${d.s.enrolled} 条成绩</span></div>`
}
function gotoTask(id){
    modal.close()
    if(id==='unassigned')return guard(async()=>{
        if(scope!==null&&!(await load(lib,null,'student',true)))return
        goTo('student',-1,id)
    })
    goTo(id==='missing'?'score':id==='fail'?'warn':'student',-1,id)
}
function bandDetails(key){
    const k=+key
    let list=[]
    for(const a of rows)for(let i=0;i<cs.length;i++){
        const v=a.scores[i]
        if((segment<0||segment===i)&&v>=0&&(v<60?0:Math.min(4,Math.floor(v/10)-5))===k)
            list.push({a,i,v})
    }
    list.sort((a,b)=>b.v-a.v)
    const title=segment<0?'全科':esc(cs[segment].name)
    popup(`${title} · ${bands[k]} · ${list.length} 条`,list.length?matrix(['学生','班级','课程','成绩'],list.map(({a,i,v})=>tr([name(a),room(a.room),esc(cs[i].name),score(v)])).join('')):empty('此区间暂无成绩'),null,'',true)
}


function drawTrend(el,data,first,second,detailMode=false){
    const list=data.slice(-7),n=list.length
    const values=list.flatMap(x=>[x.a,x.b]).filter(v=>v>=0)
    if(!values.length){el.innerHTML=empty('暂无可对比的成绩');return}
    let hi=Math.max(...values),lo=Math.min(...values)
    const step=Math.max(5,Math.ceil((hi-lo+5)/20)*5)
    let min=Math.max(0,Math.floor((lo-2)/5)*5)
    let max=Math.min(100,min+step*4)
    if(max<hi)max=Math.min(100,Math.ceil(hi/5)*5)
    min=Math.max(0,max-step*4)
    const x=i=>n===1?50:i/(n-1)*100
    const y=value=>(max-value)/(max-min)*100
    const id=detailMode?'personalFill':'courseFill'
    const curve=(field,cls)=>{
        let groups=[],part=[]
        list.forEach((it,i)=>{
            if(it[field]>=0)part.push([x(i)*6,y(it[field])*2])
            else if(part.length){groups.push(part);part=[]}
        })
        if(part.length)groups.push(part)
        return groups.map(points=>{
            let path='M'+points[0].join(' ')
            for(let i=1;i<points.length;i++){
                const [px,py]=points[i-1],[nx,ny]=points[i],dx=(nx-px)*.42
                path+=` C ${px+dx} ${py} ${nx-dx} ${ny} ${nx} ${ny}`
            }
            return (field==='a'?`<path d="${path} V200 H${points[0][0]} Z" fill="url(#${id})"/>`:'')+
            `<path class="${cls}" d="${path}" fill="none" vector-effect="non-scaling-stroke"/>`
        }).join('')
    }
    const textLabel=it=>esc(it.id?it.title:'本次')
    const legend=`<div class="lineKey"><span><i></i>${esc(first)}</span><span><i></i>${esc(second)}</span></div>`
    const point=(v,field)=>v>=0?`<i class="pin ${field}" style="top:${y(v)}%"></i>`:''
    const columns=list.map((it,i)=>`<button type="button" style="left:${x(i)}%;width:${n===1?88:100/(n-1)}%" class="hotspot ${x(i)<25?'start':x(i)>75?'end':''}" ${detailMode?'':`data-act="${it.id?'past':'nav'}" data-id="${it.id||'analysis'}"`} aria-label="${textLabel(it)}，${esc(first)} ${fmt(it.a)}，${esc(second)} ${fmt(it.b)}">
      ${point(it.b,'other')}${point(it.a,'main')}
      <span class="xLabel">${textLabel(it)}</span>
      <span class="pointInfo"><strong>${textLabel(it)} ${esc(it.day)}</strong><span>${esc(first)} <b>${fmt(it.a)}</b></span><span>${esc(second)} <b>${fmt(it.b)}</b></span></span>
    </button>`).join('')
    el.innerHTML=`${legend}<div class="lineSpace"><div class="linePlot">
        ${Array.from({length:5},(_,i)=>`<span class="gridline" style="top:${i*25}%"><b>${max-(max-min)*i/4}</b></span>`).join('')}
        <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#4877ff" stop-opacity=".27"/><stop offset="1" stop-color="#618aff" stop-opacity=".015"/></linearGradient></defs>
        ${curve('b','lineB')}${curve('a','lineA')}</svg>${columns}</div></div>`
}
async function refreshTrend(){
    const el=$('#lineChart')
    if(!el)return
    const id=trendCourse
    try{
        const points=await getPoints('',id)
        if(el!==$('#lineChart')||trendCourse!==id)return
        const overall=new Map(d.timeline.map(ex=>[ex.id,ex.avg]))
        const title=cs.find(c=>c.id===id)?.name||'课程均分'
        drawTrend(el,points.map(it=>({...it,a:it.avg,b:overall.get(it.id)??-1})),title,'全部课程')
    }catch(e){el.innerHTML=empty(esc(e.message))}
}
function examPage(){
    return `<section class="card examCurrent">
        <div>${sectionIcon('edit',0)}<div><h2>本次考试 ${tag('录入中','green')}</h2><span>${rows.length} 名学生 · ${cs.length} 门课程 · 已录 ${d.s.count} 条 · 待录 ${d.s.missing} 条</span></div></div>
        <div class="actions">${b('nav','继续录入','edit','','score')}</div></section>
        <section class="card"><div class="cardhead"><h2>历史考试 <span class="muted">${Math.max(0,d.timeline.length-1)} 次</span></h2>
        <label class="field">${icon('search',16)}<input id="examQuery" type="search" placeholder="搜索考试名称或日期"></label></div>
        <div id="archiveList">${archiveList('')}</div>
        ${help('班级筛选只影响查看和统计。归档、下载与载入均针对整个成绩库。历史考试按日期排序，单独保存，不受 20 个自动版本限制。')}</section>`
}
function archiveList(q){
    const list=d.timeline.filter(v=>v.id&&(v.day+v.title).toLowerCase().includes(q.toLowerCase())).reverse()
    if(!list.length)return empty(q?'没有匹配的考试':'归档后，这里会显示历次考试')
    return matrix(['考试名称','考试日期','已录成绩','平均分','中位数','及格率','操作'],list.map(ex=>tr([
        link('past',esc(ex.title),ex.id),esc(ex.day),ex.count,fmt(ex.avg),fmt(ex.median),pct(ex.rate),
        link('past','明细',ex.id)+link('renameExam','编辑',ex.id)+link('exportExam','下载',ex.id)
    ])).join(''),'examTable')
}
function renderArchiveList(){$('#archiveList').innerHTML=archiveList($('#examQuery').value.trim())}
function getExam(id){return d.timeline.find(v=>v.id===+id)}
function archiveForm(id=0){
    const previousExam=id?getExam(id):null
    const now=new Date(),today=new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10)
    const enrolled=d.students.reduce((n,a)=>n+a.enrolled,0),done=d.students.reduce((n,a)=>n+a.done,0)
    if(!id&&!done)return toast('请先录入至少一条成绩')
    popup(id?'编辑考试信息':'归档本次考试',
        `<div class="formgrid">${field('考试名称','title',previousExam?.title||'','placeholder="例如 期中考试" required maxlength="21"')}${field('考试日期','day',previousExam?.day||today,'type="date" required min="1000-01-01" max="9999-12-31"')}</div>`+
        (id?'':`<p>归档「${libs[lib]}」全部 ${d.students.length} 名学生的选课和成绩。已录 ${done} 条，待录 ${enrolled-done} 条。</p>
        <label class="newround"><input type="checkbox" name="next">同时开始下一次考试</label>
        <p class="subNote">勾选后，系统先归档，再将工作区已录成绩设为待录，保留学生、课程和选课。不勾选则保留当前成绩。</p>`),
        f=>{
            const title=f.get('title').trim(),day=f.get('day')
            if(!title||new TextEncoder().encode(title).length>63)throw Error('请填写考试名称，最多 63 个 UTF-8 字节')
            const reset=f.has('next')
            const payload=[id||Number(reset),day,title].join('\n')
            if(reset)return ask('确认归档并开始下一次考试？',`将 ${done} 条成绩存入「${esc(title)}」，全库工作区将保留选课并清空分数。`,()=>save('归档并开启下一次考试',payload,'archive'),'确认开始')
            save(id?'编辑考试信息':'考试归档',payload,id?'rename':'archive')
        },id?'保存':'确认归档')
}
async function openExam(id){
    const meta=getExam(id)
    if(!meta)return
    const data=await api('past',[rev(),id,scopeParam()].join('\n'))
    archiveView={data,meta}
    popup(`考试明细 · ${esc(meta.title)}`,`<div class="historyTop"><span>${esc(meta.day)}　${room(scope??'全部班级')}　已录 ${data.s.count} 条　均分 ${fmt(data.s.avg)}　及格率 ${pct(data.s.rate)}</span></div>
        <div class="actions archiveTools"><label class="field">${icon('search',16)}<input type="search" id="examFilter" placeholder="搜索姓名或学号"></label>
        ${select('examSubject',option(-1,'全部课程',-1)+data.courses.map((c,i)=>option(i,c.name,-1)).join(''),'tiny','','历史课程')}</div>
        <div id="examRows"></div><div class="actions bottom">${b('recall','载入工作区','undo','',id)}${b('exportExam','整场备份','archive','',id)}${b('exportExamRows','导出当前表格','export','primary')}</div>`,null,'',true)
    modal.classList.add('archiveDialog')
    renderExamRows()
}
function renderExamRows(){
    const a=archiveView.data,query=$('#examFilter').value,k=+$('#examSubject').value
 
    const stats=k<0?a.s:a.courses[k].s
    $('.historyTop').textContent=[archiveView.meta.day,scope===null?'全部班级':scope||'未分班',k<0?'全部课程':a.courses[k].name,`已录 ${stats.count} 条`,`均分 ${fmt(stats.avg)}`,`及格率 ${pct(stats.rate)}`].join('　')
    const ks=k<0?a.courses.map((_,i)=>i):[k]
    const list=a.students.filter(r=>(scope===null||r.room===scope)&&match(r,query))
    list.sort((s,t)=>(s.ranks[k+1]||Infinity)-(t.ranks[k+1]||Infinity))
    Object.assign(archiveView,{filtered:list,subject:k,keys:ks})
    $('#examRows').innerHTML=list.length?matrix(['名次','学号','姓名','班级',...ks.map(j=>compact(a.courses[j])),...(k<0?['均分']:[])],
        list.map(s=>tr([s.ranks[k+1]||'—',s.id,esc(s.name),room(s.room),...ks.map(j=>score(s.scores[j])),...(k<0?[fmt(s.avg)]:[])])).join('')):empty('此范围内没有匹配记录')
}

function exportExamRows(){
    const {data:a,meta,filtered:students,subject:k,keys:ks}=archiveView
    if(!students.length)return message('当前筛选无匹配记录')
    const headers=['考试名称','时间','名次','学号','姓名','班级',...ks.map(i=>a.courses[i].name),...(k<0?['均分']:[])]
    const lines=students.map(s=>[meta.title,meta.day,s.ranks[k+1]||'—',s.id,s.name,s.room,...ks.map(j=>s.scores[j]===-2?'未选':s.scores[j]===-1?'待录':s.scores[j]),...(k<0?[fmt(s.avg,2)]:[])])
    download(`考试成绩-${meta.day}-${meta.id}.csv`,csvContent([headers,...lines]))
}
async function exportExam(id){
    const text=await api('export',rev()+'\n'+id)
    download(`${libs[lib]}-${getExam(id).day}-${id}.dat`,text)
}
function showProfile(id){
    const a=find(id)
    if(!a)return
    profileId=id
    const selector=select('profileCourse',trendOptions('',true),'tiny','','档案课程').replace('<select ',`<select data-sid="${id}" `)
    const summary=`<div class="identity"><div>${name(a)}<span>${a.id}　${room(a.room)}　${genders[a.gender]}</span></div>
        <div>${[['总分',fmt(a.total,0)],['均分',fmt(a.avg,2)],['综合名次',a.ranks[0]||'—'],['已录成绩',a.done+' / '+a.enrolled]].map(([t,x])=>`<div><small>${t}</small><strong>${x}</strong></div>`).join('')}</div></div>`
    const table=matrix(['课程','成绩','课程均分','与均分差','单科名次'],cs.map((c,i)=>{
        const x=a.scores[i],diff=x-c.s.avg
        return tr([esc(c.name),score(x),fmt(c.s.avg),x<0?'—':`<b class="${diff>=0?'great':'bad'}">${diff>0?'+':''}${diff.toFixed(1)}</b>`,a.ranks[i+1]||'—'])
    }).join(''))
    popup('学生档案 · 个人成绩单',`${summary}${d.timeline.length>1?`<div class="profileHeading"><h3>历次成绩</h3>${selector}</div><div id="profileLine"></div>`:''}${table}
        ${help('当前排名与均分范围 · '+room(scope??'全部班级')+'。历史成绩按学号匹配，单科按课程编号匹配。选课全部录齐后计算综合成绩。')}
        <div class="actions bottom">${b('print','打印成绩单','print')}${b('student','编辑学生','user','',id)}${b('marks','录入成绩','edit','primary',id)}</div>`,null,'',true)
    modal.classList.add('profile')
    if($('#profileLine'))refreshProfile(id,'')
}
async function refreshProfile(id,course){
    const el=$('#profileLine'),ticket=++profileTicket
    try{
        const data=await getPoints(id,course)
        if(ticket!==profileTicket||id!==profileId||!el.isConnected)return
        modal.querySelector(".profileHeading h3").textContent = "历次成绩 · "+(cs.find(c=>c.id===course)?.name||"综合均分")
        drawTrend(el,data.map(v=>({...v,a:v.personal,b:v.avg})),'个人成绩',course?'课程均分':'全科成绩均分',true)
    }catch(e){el.innerHTML=empty(esc(e.message))}
}
const examActions={
    archive:()=>archiveForm(),renameExam:archiveForm,past:openExam,exportExam,exportExamRows,
    recall:id=>ask('载入整份历史考试？',`全库工作区的学生、课程和成绩将替换为「${esc(getExam(id).title)}」的内容。旧工作区可从数据中心恢复，考试档案本身不变。`,()=>save('载入历史考试',id,'recall'),'确认载入'),
    todo:gotoTask,todos:()=>popup('待办事项',todosList()),band:bandDetails,
    fillMissing:i=>goTo('score',+i,'missing')
}



