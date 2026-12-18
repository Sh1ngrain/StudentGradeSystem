'use strict'
const $=s=>document.querySelector(s)
const view=$('#view'), modal=$('#modal')
const pages={home:['grid','成绩总览'],student:['users','学生管理'],course:['book','课程管理'],score:['edit','成绩录入'],exams:['calendar','考试档案'],rank:['rank','成绩排名'],compare:['switch','考试对比'],analysis:['chart','统计分析'],warn:['warn','学业预警'],data:['db','数据中心']}
const libs={demo:'演示库',large:'大样本库',v2:'V2 副本',main:'我的成绩库'}
const genders=['未填写','男','女','其他']
const colors=['#f07879','#ffb653','#31c5ab','#8591fb','#3766ec']
const bands=['60 分以下','60–69 分','70–79 分','80–89 分','90–100 分']
let lib=localStorage.gradeLib in libs?localStorage.gradeLib:'demo'
let d,rows=[],cs=[],scope=null,page='home',query='',filter='',p=1,metric='avg',segment=-1,subject=-1,sort='',dir=1
let draft=new Map(),saving=false,busy=false,toastTimer,formAction,shown=[]
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const room=x=>esc(x||'未分班')
const fmt=(x,n=1)=>x<0||x==null?'—':Number(x).toFixed(n)
const pct=(x,n=1)=>x<0?'—':fmt(x,n)+'%'
const fail=a=>a.scores.some(x=>x>=0&&x<60)
const missing=a=>a.done<a.enrolled
const help=(s)=>`<p class="help">${s}</p>`
const b=(act,text,ic='',cls='',id='',title='')=>`<button type="button" class="btn ${cls}" data-act="${act}" data-id="${esc(id)}" ${title?`title="${esc(title)}" aria-label="${esc(title)}"`:''}>${icon(ic,17)}${text}</button>`
const link=(act,text,id='')=>b(act,text,'','link',id)
const option=(v,t,sel)=>`<option value="${esc(v)}" ${String(v)===String(sel)?'selected':''}>${esc(t)}</option>`
const select=(id,opts,cls='',ic='',label='筛选')=>`<label class="select ${cls}">${icon(ic,16)}<select id="${id}" aria-label="${label}">${opts}</select>${icon('down',14)}</label>`
const courses=(sel,first='全部课程')=>(first?option(-1,first,sel):'')+cs.map((c,i)=>option(i,c.name,sel)).join('')
const scopeSelect=()=>select('scope',option(-1,'全部班级',scope===null?-1:0)+d.rooms.map((r,i)=>option(i,r.name||'未分班',scope===r.name?i:-1)).join(''),'','school','班级范围')
const tag=(t,c='')=>`<span class="tag ${c}">${t}</span>`
const empty=t=>`<div class="empty">${icon('book',30)}${t}</div>`
const matrix=(heads,body,cls='')=>`<div class="scroll"><table class="${cls}"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`
const tr=cells=>`<tr>${cells.map(x=>`<td>${x}</td>`).join('')}</tr>`
const find=id=>d.students.find(a=>a.id===id)
const rev=()=>d.history[0].id
const match=(a,q=query)=>[a.name,a.id,a.room].some(t=>t.toLowerCase().includes(q.trim().toLowerCase()))
const name=a=>`<button class="person" type="button" data-act="detail" data-id="${a.id}"><span class="avatar a${d.students.indexOf(a)%6}">${esc(Array.from(a.name||'学')[0])}</span><span title="${esc(a.name)}">${esc(a.name||'未填写')}</span></button>`
const score=x=>x===-2?'<span class="muted">未选</span>':x===-1?'<span class="pending">待录</span>':`<span class="${x<60?'bad':x>=90?'great':''}">${x}</span>`
const compact=c=>esc(c.name==='C语言程序设计'?'C 语言':c.name==='数据结构与工程实践'?'数据结构':c.name)
function toast(t){
    const el=$('#notice')
    el.textContent=t
    el.className='visible'
    clearTimeout(toastTimer)
    toastTimer=setTimeout(()=>el.className='',3400)
}
function message(t){
    if(modal.open&&$('#err')) $('#err').textContent=t
    else toast(t)
}
async function api(op,body='',key=lib){
    let r
    try{
        r=await fetch(op==='quit'?'/quit':`/api/${key}/${op}`,{method:'POST',headers:{'X-Grade':'3'},body})
    }catch{throw Error('本地服务未连接，请重新启动本机成绩服务')}
    if((op==='download'||op==='export')&&r.ok)return r.text()
    const v=await r.json()
    if(!r.ok)throw Error(v.error||'操作失败')
    return v
}
// 只保留当前浏览记录的视图设置，不写入姓名、搜索词或成绩草稿。
let resumeView=history.state?.gradeView
if(resumeView && Object.hasOwn(pages,resumeView.page) && Object.hasOwn(libs,resumeView.lib)){
    page=resumeView.page
    lib=resumeView.lib
    scope=typeof resumeView.scope==='string'?resumeView.scope:null
}else resumeView=null
function rememberView(){
    const state={page,lib,scope,subject:cs[subject]?.id,filter}
    if(page==='compare' && comparePage && $('#baseline')){
        state.compare={from:+$('#baseline').value,to:+$('#targetExam').value,
            course:comparePage.course,which:comparePage.which,order:comparePage.sort}
    }
    history.replaceState({...history.state,gradeView:state},'')
}
function reset(){
    query=filter=sort=''
    dir=p=1
    segment=subject=-1
    draft.clear()
}
async function load(key=lib,s=scope,go=page,clear=false){
    if(busy)return
    busy=true
    try{
        let next=await api('state',s===null?'':'@'+s,key)
        if(s!==null&&!next.rooms.some(r=>r.name===s)){
            s=null
            next=await api('state','',key)
        }
        let timeline
        try { timeline=await api('trend',[next.history[0].id,s===null?'':'@'+s,'',''].join('\n'),key) }
        catch(e){timeline=[];toast('历史趋势暂不可用，'+e.message)}
        if(lib!==key) trendCourse=''
        d=next;lib=key;scope=s;page=go
        d.timeline=timeline
        localStorage.gradeLib=lib
        cs=d.courses
        rows=d.students.filter(a=>scope===null||a.room===scope)
        if(clear)reset()
        if(subject>=cs.length)subject=-1
        if(segment>=cs.length)segment=-1
        if(resumeView && lib===resumeView.lib && page===resumeView.page && scope===resumeView.scope){
            subject=cs.findIndex(c=>c.id===resumeView.subject)
            filter=resumeView.filter||''
        }else resumeView=null
        draw()
        resumeView=null
        return true
    }catch(e){
        if(!d)view.innerHTML=`<section class="card pad">${esc(e.message)} ${b('reload','重试','undo')} ${b('library','切换成绩库','switch')}</section>`
        else message(e.message)
        return false
    }finally{busy=false}
}
async function save(label,commands,op='edit'){
    if(saving||busy)return
    if(op==='edit'&&!commands.length){toast('没有需要保存的修改');return}
    saving=true
    try{
        if(op==='edit'&&commands.flat().some(x=>/[\t\r\n\0]/.test(String(x))))throw Error('字段不能包含制表符或换行')
        let payload=op==='edit'?label+'\n'+commands.map(x=>x.join('\t')).join('\n'):commands
        if(new Blob([payload]).size>1048500)throw Error('内容过大，请分批操作')
        await api(op,rev()+'\n'+payload)
        modal.close()
        draft.clear()
        if(await load(lib,op==='edit'?scope:null,page,op!=='edit'))toast(label+'成功，已保存到'+libs[lib])
        else toast('已保存，请刷新页面重新加载')
    }catch(e){message(e.message)}
    finally{saving=false}
}
function guard(fn){
    if(!draft.size)return fn()
    ask('放弃未保存的修改？',`还有 ${draft.size} 处成绩修改未保存。`,()=>{draft.clear();fn()},'放弃修改')
}
function goTo(key,c=-1,f=''){
    guard(()=>{
        reset()
        page=key
        subject=c
        filter=f
        document.body.classList.remove('expanded')
        draw()
        window.scrollTo(0,0)
    })
}
function draw(){
    document.body.dataset.page=page
    const alerts=rows.filter(a=>fail(a)||missing(a)).length
    $('#side').innerHTML=`<button class="brand" data-act="nav" data-id="home"><img src="/logo.svg" alt=""><span>知序教务</span></button>
    <nav>${Object.entries(pages).map(([id,[ic,t]])=>`${({home:'<small>工作空间</small>',student:'<small>教学管理</small>',rank:'<small>成绩分析</small>',data:'<small>系统</small>'})[id]||''}
    <button class="${page===id?'active':''}" data-act="nav" data-id="${id}">${icon(ic,19)}${t}${id==='warn'&&alerts?`<em>${alerts}</em>`:''}</button>`).join('')}</nav>
    <div class="sidefoot"><img src="/campus.svg" alt=""><button class="lib" data-act="library"><i>${icon('db',19)}</i><div><strong>${libs[lib]}</strong><small><u></u>本地已连接</small></div>${icon('switch',16)}</button></div>`
    $('#top').innerHTML=`<div class="row">${b('toggle','','menu','square','','折叠菜单')}<i class="divider"></i><span class="crumb">教务工作台 ${icon('right',13)}</span><strong>${pages[page][1]}</strong></div>
    <div class="row topRight"><button data-act="search" class="searchbox">${icon('search',17)}<span>搜索学生、课程</span><kbd>Ctrl K</kbd></button>
    <button data-act="todos" class="bell" aria-label="待办事项" title="待办事项">${icon('bell',20)}${alerts?'<i></i>':''}</button>
    <i class="divider"></i><button data-act="profile" class="admin"><span class="avatar">${icon('user',18)}</span><span>管理员</span>${icon('down',14)}</button></div>`
    document.title=pages[page][1]+' · 知序教务'
    const xport=b('csv','导出报表','export')
    const actions={
        exams:b('nav','考试对比','switch','','compare')+b('archive','归档本次考试','plus','primary'),
        home:xport+b('nav','录入成绩','edit','primary','score'),
        student:b('moveClass','批量分班','school')+b('paste','批量导入','upload')+b('student','新增学生','plus','primary'),
        course:b('course','新增课程','plus','primary'),
        compare:b('exportComparison','导出对比表','export','primary'),score:b('importScores','导入表格','upload')+b('pasteScores','粘贴成绩','list')+b('submitScores','保存修改','save','primary'),
        rank:xport,analysis:b('print','打印报告','print','primary'),warn:xport,
        data:b('library','切换成绩库','switch')+b('backup','下载备份','export','primary')
    }
    view.innerHTML=`<div class="heading"><h1>${pages[page][1]}</h1><span class="printScope">${libs[lib]} · ${room(scope??'全部班级')} · ${esc(d.history[0].time)}</span><div class="actions">${page==='data'?'':scopeSelect()}${actions[page]}</div></div><div id="content"></div>`
    let el=$('#content')
    if(page==='compare'){el.innerHTML=compareInit();refreshComparison()}
    else if(page==='exams')el.innerHTML=examPage()
    else if(page==='data')el.innerHTML=dataPage()
    else if(page==='course')el.innerHTML=coursePage()
    else if(page==='analysis')el.innerHTML=kpis()+charts()+analysis()
    else{
        el.innerHTML=(page==='home'?homeOverview():'')+`<section class="card list">${tools()}<div id="table"></div></section>`
        renderTable()
        if(page==='home')refreshTrend()
    }
    rememberView()
}


function spark(nums,key){
    if(nums.length<2)return ''
    let min=Math.min(...nums),max=Math.max(...nums),range=max-min||1
    let pt=nums.map((x,i)=>[i*92/(nums.length-1),29-(x-min)*22/range])
    let path=`M${pt[0].join(' ')}`
    for(let i=1;i<pt.length;i++){
        let [x,y]=pt[i],[a,b]=pt[i-1],m=(x+a)/2
        path+=` C${m} ${b} ${m} ${y} ${x} ${y}`
    }
    return `<svg viewBox="-2 0 96 40" class="spark" aria-hidden="true"><defs><linearGradient id="s${key}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".26"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="${path} L92 40H0Z" fill="url(#s${key})"/><path d="${path}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.25"/></svg>`
}
function kpis(){
    const s=d.s
    const cards=[
        ['users','学生总数',rows.length,'人','student',cs.map(c=>c.s.enrolled),'选课人数'],
        ['bars','平均成绩',fmt(s.avg),'分','analysis',cs.filter(c=>c.s.count).map(c=>c.s.avg),'平均分'],
        ['pass','及格率',s.count?fmt(s.rate):'—','%','analysis',cs.filter(c=>c.s.count).map(c=>c.s.rate),'及格率'],
        ['award','优秀率',s.count?fmt(100*s.good/s.count):'—','%','rank',cs.filter(c=>c.s.count).map(c=>100*c.s.good/c.s.count),'优秀率']
    ]
    return `<div class="kpis">${cards.map(([ic,label,x,u,key,arr,t],i)=>`<button class="card kpi k${i}" data-act="nav" data-id="${key}" title="小图按课程顺序显示各科${t}"><div><i>${icon(ic,20)}</i>${label}</div><strong>${x}<small>${x==='—'?'':u}</small></strong>${spark(arr,i)}</button>`).join('')}</div>`
}
function charts(){
    return `<div class="charts">
    <section class="card chart"><div class="cardhead"><h2>课程成绩对比</h2><div class="seg">${['avg','rate'].map((t,i)=>b('metric',i?'及格率':'平均分','',metric===t?'on':'',t)).join('')}</div></div>
    <div id="bars">${bars()}</div></section>
    <section class="card chart"><div class="cardhead"><h2>成绩分布</h2>${select('segment',courses(segment),'tiny','','分布课程')}</div><div id="donut">${donut()}</div></section></div>`
}
function bars(){
    if(!cs.length)return empty('添加课程后查看对比')
    const suffix=metric==='avg'?'':'%'
    return `<div class="plot"><div class="scale">${[100,80,60,40,20,0].map(v=>`<span>${v}${suffix}</span>`).join('')}</div>
    <div class="barScroll"><div class="cols" style="min-width:${cs.length*65}px">
    ${[0,20,40,60,80,100].map(y=>`<i style="bottom:${y}%"></i>`).join('')}
    ${cs.map((c,i)=>{
        let v=c.s[metric]
        return `<button class="column" data-act="column" data-id="${i}" title="${esc(c.name)} · ${fmt(v)}${suffix} · 查看分布"><div style="height:${Math.max(0,v)}%"><b>${fmt(v)}${v<0?'':suffix}</b></div><span>${compact(c)}</span></button>`
    }).join('')}</div></div></div>`
}
function donut(){
    let s=segment===-1?d.s:cs[segment].s
    let offset=0,arcs='',legend=''
    for(let i=4;i>=0;i--){
        let v=s.dist[i],portion=s.count?v/s.count*100:0,gap=Math.min(.78,portion*.22)
        if(v)arcs+=`<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="${colors[i]}" stroke-width="15" stroke-dasharray="${portion-gap} ${100-portion+gap}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"><title>${bands[i]} · ${v} 条</title></circle>`
        offset+=portion
        legend+=`<button type="button" data-act="band" data-id="${i}" title="查看本分数段的成绩"><i style="background:${colors[i]}"></i><span>${bands[i]}</span><b>${v}</b><small>${s.count?pct(portion):'—'}</small></button>`
    }
    return `<div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="49" fill="none" stroke="#eff3fa" stroke-width="15"/>${arcs}</svg><div><strong>${s.count}</strong>已录成绩</div></div><div class="legend">${legend}</div>`
}
function tools(){
    let html=''
    if(page==='home')html=`<h2>学生成绩明细</h2>${b('nav','全部成绩 '+icon('arrow',15),'','link more','score')}`
    else if(page==='score'||page==='rank')html=select('subject',courses(subject,page==='score'?'全部课程':'综合排名'),'','','选择课程')+(page==='score'?'<span id="changes"></span>':'')
    else if(page==='warn')html=`<h2>需要关注的学生</h2>`
    else html=`<h2>学生名单</h2>`
    const values=page==='warn'?[['','全部预警'],['fail','不及格'],['missing','待录入']]:page==='rank'?[['','全部名次'],['top','前 10 名']]:[['','全部状态'],['fail','不及格'],['missing','待录入'],['complete','已录齐'],['none','未选课'],...(page==='student'?[['unassigned','未分班']]:[])]
    const inputs=`<div class="actions"><label class="field">${icon('search',16)}<input type="search" id="query" value="${esc(query)}" placeholder="搜索姓名或学号" aria-label="搜索姓名或学号"></label>${select('filter',values.map(([v,t])=>option(v,t,filter)).join(''),'tiny','','筛选状态')}${page==='student'||page==='score'?b('csv','导出','export','mini'):''}</div>`
    return `<div class="cardhead tools">${html}${inputs}</div>`+
    (page==='score'?help('输入 0–100 的整数，清空为待录。填入未选课程即选课，按 Enter 向下移动。可直接粘贴 Excel 的一列或多列。'):page==='rank'?help('综合排名仅纳入已选且录齐的学生，不同选课组合的均分仅供参考。同分并列，下一名跳号。'):'')
}
function indexes(){
    return (page==='score'||page==='rank')&&subject!==-1?[subject]:cs.map((_,i)=>i)
}
function filtered(){
    let list=rows.filter(a=>match(a))
    if(page==='rank')list=list.filter(a=>a.ranks[subject+1]).sort((a,b)=>a.ranks[subject+1]-b.ranks[subject+1]||a.id.localeCompare(b.id))
    if(page==='warn')list=list.filter(a=>fail(a)||missing(a))
    if(filter)list=list.filter(a=>{
        const single=page==='score'&&subject>=0, x=a.scores[subject]
        return {unassigned:!a.room,fail:single?x>=0&&x<60:fail(a),missing:single?x===-1:missing(a),complete:single?x>=0:a.avg>=0,none:single?x===-2:!a.enrolled,top:a.ranks[subject+1]<=10}[filter]
    })
    if(sort)list.sort((a,b)=>{
        const field=a=>sort[0]==='#'?a.scores[+sort.slice(1)]:a[sort]
        let x=field(a),y=field(b)
        if(typeof x==='string')return x.localeCompare(y,'zh-CN',{numeric:true})*dir
        if(x<0||y<0)return (x<0)-(y<0)
        return (x-y)*dir
    })
    return list
}
const col=(t,key)=>`<button class="sort" data-act="sort" data-id="${key}">${t}${sort===key?(dir>0?' ↑':' ↓'):icon('sort',13)}</button>`
const cellKey=(id,k)=>id+':'+k
function cell(a,k){
    let key=cellKey(a.id,k),x=draft.get(key)??a.scores[k]
    return `<input inputmode="numeric" class="mark ${typeof x==='string'?'invalid':draft.has(key)?'dirty':''}" aria-label="${a.id} ${esc(cs[k].name)}" data-a="${a.id}" data-k="${k}" placeholder="${a.scores[k]===-2?'未选':'待录'}" value="${typeof x==='number'&&x<0?'':esc(x)}">`
}
function renderTable(){
    shown=filtered()
    const size=page==='home'?8:page==='score'?50:15,max=Math.max(1,Math.ceil(shown.length/size))
    p=Math.min(max,Math.max(p,1))
    let part=shown.slice((p-1)*size,p*size)
    const ks=indexes()
    let cols=[col('学号','id'),col('姓名','name'),col('班级','room')]
    if(page==='student')cols.push('性别','已录 / 选课',col('均分','avg'),'状态','操作')
    else if(page==='warn')cols.push('不及格课程','待录入课程','操作')
    else if(page==='rank')cols=['名次','学号','姓名','班级',...(subject===-1?['选课','总分','平均成绩']:['单科成绩']),'操作']
    else cols.push(...ks.map(k=>`<span title="${esc(cs[k].name)}">${col(compact(cs[k]),'#'+k)}</span>`),...(page==='home'?[col('均分','avg')]:[]),'操作')
    const lines=part.map(a=>{
        let cells=[`<span class="code">${a.id}</span>`,name(a),room(a.room)]
        const edit=link('marks','录入',a.id)
        if(page==='student')cells.push(genders[a.gender],a.done+' / '+a.enrolled,fmt(a.avg),[fail(a)?tag('不及格','red'):'',missing(a)?tag('待录','orange'):''].join(' ')||(!a.enrolled?tag('未选课'):tag('已录齐','green')),link('student','编辑',a.id)+edit)
        else if(page==='warn'){
            const ls=bad=>a.scores.map((x,i)=>(bad?x>=0&&x<60:x===-1)?tag(compact(cs[i])+(bad?' '+x:''),bad?'red':'orange'):'').filter(Boolean).join(' ')||'—'
            cells.push(`<div class="tags">${ls(true)}</div>`,`<div class="tags">${ls(false)}</div>`,edit)
        }else if(page==='rank'){
            let rank=a.ranks[subject+1]
            cells.unshift(`<strong class="medal m${rank}">${rank}</strong>`)
            cells.push(...(subject===-1?[a.enrolled,a.total,`<strong class="blue">${fmt(a.avg,2)}</strong>`]:[score(a.scores[subject])]),link('detail','成绩单',a.id))
        }else{
            cells.push(...ks.map(k=>page==='score'?cell(a,k):score(a.scores[k])))
            if(page==='home')cells.push(`<b>${fmt(a.avg)}</b>`)
            cells.push(page==='home'?link('detail','详情',a.id):link('marks','选课',a.id))
        }
        return tr(cells)
    }).join('')
    const isEmpty=!d.students.length
    $('#table').innerHTML=(part.length?matrix(cols,lines,page):empty((isEmpty?'当前成绩库还没有学生':page==='rank'?'暂无符合排名条件的成绩':'没有符合条件的学生')+(isEmpty?b('student','新增学生','plus','primary'):'')))+
        `<div class="pager"><span>共 ${shown.length} 名学生</span>${b('prev','','left','mini','','上一页').replace('<button',p===1?'<button disabled':'<button')}<b>${p} / ${max}</b>${b('next','','right','mini','','下一页').replace('<button',p===max?'<button disabled':'<button')}</div>`
    changes()
}
function changes(){
    if($('#changes'))$('#changes').textContent=draft.size?`${draft.size} 处待保存`:''
}


function coursePage(){
    return `<section class="card"><div class="cardhead"><h2>课程列表 · ${cs.length}</h2>${b('csv','导出统计','export','mini')}</div>`+
    (cs.length?matrix(['课程编号','课程名称','选课人数','录入进度','平均分','及格率','操作'],cs.map((c,i)=>{
        let s=c.s
        return tr([c.id,`<b>${esc(c.name)}</b>`,s.enrolled,`<div class="progress"><div style="width:${s.enrolled?100*s.count/s.enrolled:0}%"></div></div>${s.count} / ${s.enrolled}`,fmt(s.avg),pct(s.rate),link('course','编辑',i)+link('enroll','选课',i)+link('entry','录入',i)])
    }).join('')):empty('点击「新增课程」开始建立课程表'))+help('班级筛选影响统计和批量选课。课程名称和编号由全库共享。')+'</section>'
}
function analysis(){
    return `<section class="card block"><div class="cardhead"><h2>课程统计</h2>${b('csv','导出统计','export','mini')}</div>`+
    matrix(['课程','已录','待录','最高分','最低分','平均分','及格率','优秀率','排名'],cs.map((c,i)=>{
        let s=c.s
        return tr([esc(c.name),s.count,s.missing,fmt(s.max,0),fmt(s.min,0),fmt(s.avg,2),pct(s.rate),s.count?pct(100*s.good/s.count):'—',link('ranking','查看',i)])
    }).join(''))+help('按已录成绩统计，0 分计入。达到 60 分为及格，达到 90 分为优秀。')+`</section><section class="card block"><div class="cardhead"><h2>班级对比 · 全库</h2></div>`+
    matrix(['班级','学生','已录齐','综合均分','有不及格','有待录入'],d.rooms.map(r=>tr([room(r.name),r.count,r.complete,fmt(r.avg,2),r.warn,r.missing])).join(''))+help('班级综合均分为选课且成绩录齐的学生个人均分的平均值。')+'</section>'
}

function moveClass(){
    popup('批量分班',field('目标班级','target','','list="rooms" placeholder="选择或输入班级，留空即取消分班"')+roomList()+
        `<div class="actions rowtools">${b('checkAll','全选当前结果','','mini')}${b('uncheck','全不选','','mini')}<span>共 ${shown.length} 人</span></div>
        <div class="checks roster">${shown.map(a=>`<label><input type="checkbox" name="member" value="${a.id}">${a.id} ${esc(a.name)} · ${room(a.room)}</label>`).join('')}</div>`,f=>{
        const roomName=f.get('target').trim()
        const members=f.getAll('member').map(find).filter(a=>a.room!==roomName)
        if(!members.length)throw Error('请选择需要变更班级的学生')
        const commands=members.map(a=>['student',a.id,a.id,a.name,a.gender,roomName])
        ask('确认分班？',`将 ${members.length} 名学生调整到「${room(roomName)}」，选课和成绩保留。`,()=>save('批量分班',commands),'确认分班')
    },'下一步',true)
}
function dataPage(){
    return `<section class="card pad"><h2>${libs[lib]} · ${d.students.length} 名学生 · ${cs.length} 门课</h2><p>本机文件 data/${lib}.sqlite3 包含全部档案。下载的 .dat 只含工作区数据，兼容 V2。考试档案可分次下载。</p>
    <div class="actions">${b('restoreFile','导入 .dat','upload')}${b('allcsv','导出全库 CSV','export')}${b('paste','批量新增学生','users')}</div></section>
    <section class="card block"><div class="cardhead"><h2>版本历史</h2><span class="muted">自动保留最近 20 个版本</span></div>`+
    matrix(['版本','保存时间','操作','学生数','课程数','恢复'],d.history.map((h,i)=>tr(['V'+h.id,esc(h.time),esc(h.title),h.ns,h.nc,i?link('restore','恢复此版本',h.id):tag('当前版本','green')])).join(''))+
    help('恢复后会生成新版本。重要数据请另外下载备份。')+'</section>'
}
function popup(title,body,fn,ok='保存',wide=false,danger=false,left=''){
    formAction=fn
    modal.className=wide?'wide':''
    modal.innerHTML=`<form id="dialogForm"><div class="cardhead"><h2>${title}</h2>${b('close','','x','square','','关闭')}</div><div class="body">${body}<div id="err" role="alert"></div></div>`+
        (fn?`<footer>${left}<div class="actions">${b('close','取消')}<button class="btn ${danger?'danger':'primary'}" type="submit">${ok}</button></div></footer>`:'')+'</form>'
    if(!modal.open)modal.showModal()
    modal.scrollTop=0
    modal.querySelector('input:not([type=checkbox]),textarea')?.focus()
}
function ask(title,body,fn,ok='确认'){
    popup(title,`<p>${body}</p>`,()=>{modal.close();fn()},ok,false,true)
}
function field(label,key,val='',attrs=''){
    return `<label class="label">${label}<input name="${key}" value="${esc(val)}" ${attrs}></label>`
}
const idAttrs='required maxlength="19" pattern="[a-zA-Z0-9_\\-]+" title="限 1–19 个英文字母、数字、下划线或连字符"'
const roomList=()=>`<datalist id="rooms">${d.rooms.map(r=>`<option value="${esc(r.name)}">`).join('')}</datalist>`
function studentForm(id){
    const a=find(id)
    popup(a?'编辑学生':'新增学生',`<div class="formgrid">${field('学号','id',id,idAttrs)}${field('姓名','name',a?.name,'maxlength="63" required')}${field('班级','room',a?.room??scope??'','list="rooms" placeholder="选择或输入新班级"')}<label class="label">性别<select name="gender">${genders.map((t,i)=>option(i,t,a?.gender||0)).join('')}</select></label></div>${roomList()}`+
        (a?'':`<h3>初始选课</h3><div class="checks">${cs.map(c=>`<label><input type="checkbox" name="enroll" value="${c.id}">${esc(c.name)}</label>`).join('')||'还没有课程，可稍后选课'}</div>`)+help('学号支持 1–19 位字母、数字、连字符或下划线。姓名和班级各限 63 个 UTF-8 字节。'),
        f=>{
            if(!f.get('name').trim())throw Error('请填写姓名')
            const next=f.get('id')
            save(a?'编辑学生':'新增学生',[['student',id,next,f.get('name').trim(),f.get('gender'),f.get('room').trim()],...f.getAll('enroll').map(c=>['score',next,c,-1])])
        },'保存',false,false,a?b('deleteStudent','删除学生','trash','link bad',id):'')
}
function courseForm(k){
    const c=cs[k]
    popup(c?'编辑课程':'新增课程',`<div class="formgrid">${field('课程编号','id',c?.id,idAttrs)}${field('课程名称','name',c?.name,'required maxlength="63"')}</div>`+help('编号限 1–19 位字母、数字、连字符或下划线。课程名最多 63 个 UTF-8 字节。')+(!c&&rows.length?`<label class="check"><input type="checkbox" name="all">为${room(scope??'全部班级')}的 ${rows.length} 名学生选课</label>`:''),
        f=>save(c?'编辑课程':'新增课程',[['course',c?.id||'',f.get('id'),f.get('name').trim()],...(f.has('all')?rows.map(a=>['score',a.id,f.get('id'),-1]):[])]),
        '保存',false,false,c?b('deleteCourse','删除课程','trash','link bad',k):'')
}
function enrollForm(k){
    const c=cs[k]
    popup('选课管理 · '+esc(c.name),`<div class="actions">${b('checkAll','全选','','mini')}${b('uncheck','全不选','','mini')}<span>${room(scope??'全部班级')} · ${rows.length} 人</span></div>
    <div class="checks roster">${rows.map(a=>`<label><input type="checkbox" name="selected" value="${a.id}" ${a.scores[k]!==-2?'checked':''}>${a.id} ${esc(a.name)} ${score(a.scores[k])}</label>`).join('')||'请先添加学生'}</div>`,f=>{
        let ids=new Set(f.getAll('selected')),changes=[],lost=0
        for(let a of rows)if(ids.has(a.id)!==(a.scores[k]!==-2)){
            changes.push(['score',a.id,c.id,ids.has(a.id)?-1:-2])
            if(a.scores[k]>=0)lost++
        }
        if(lost)ask('确认退课？',`将清除 ${lost} 条已有成绩并保存本次选课变动。`,()=>save('批量选退课',changes),'确认退课')
        else save('批量选退课',changes)
    },'保存选课',true)
}
function detail(id){showProfile(id)}
function marks(id){
    const a=find(id)
    popup('成绩与选课 · '+esc(a.name),matrix(['课程','选课','成绩（留空待录）'],cs.map((c,i)=>tr([esc(c.name),`<input type="checkbox" name="e${i}" aria-label="选课 ${c.id}" ${a.scores[i]!==-2?'checked':''}>`,`<input type="number" aria-label="分数 ${c.id}" class="mark" name="s${i}" min="0" max="100" value="${a.scores[i]>=0?a.scores[i]:''}" ${a.scores[i]===-2?'disabled':''}>`])).join(''))+(!cs.length?help('请先在课程管理中新增课程。'):''),
        f=>{
            let cmds=[],lost=0
            cs.forEach((c,i)=>{
                let v=!f.has('e'+i)?-2:!f.get('s'+i)?-1:Number(f.get('s'+i))
                if(v!==a.scores[i])cmds.push(['score',id,c.id,v])
                if(v<0&&a.scores[i]>=0)lost++
            })
            if(lost)ask('确认清除成绩？',`将清除 ${lost} 条原有成绩并保存修改。`,()=>save('修改个人成绩',cmds),'确认保存')
            else save('修改个人成绩',cmds)
        },'保存',true)
}
function library(){
    popup('切换成绩库',Object.entries(libs).map(([id,t],i)=>`<button class="choice" data-act="lib" data-id="${id}" type="button">${icon('db',21)}<div><strong>${t}</strong><small>${['39 人、6 门课的演示样本，可自由试用','240 人、8 个班、8 门课、5 场历史考试','从原项目复制的独立数据','首次使用为空，适合录入自己的数据'][i]}</small></div>${id===lib?icon('pass'):icon('right')}</button>`).join(''))
}
function profile(){
    popup('系统与帮助',`<h3>知序教务 · V3.3</h3><p>本机单用户版，使用 C11 和 SQLite。按 Ctrl + K 查找学生或课程。点击学生姓名查看历次成绩并打印成绩单。使用考试档案可保存本次成绩、开启下一次考试。</p><p>保存后可在数据中心恢复历史版本。关闭网页后服务仍在本机运行，点击下方按钮可退出。</p><div class="actions">${b('library','切换成绩库','switch')}${b('quit','退出服务','quit')}</div>`)
}
function search(){
    popup('快速查找',`<label class="field">${icon('search')}<input id="quick" type="search" placeholder="输入学号、姓名、班级或课程"></label><div id="results"></div>`)
    results('')
}
function results(q){
    const a=d.students.filter(a=>match(a,q)).slice(0,12)
    const c=cs.map((c,i)=>({...c,i})).filter(c=>(c.name+c.id).toLowerCase().includes(q.toLowerCase()))
    $('#results').innerHTML=c.map(c=>b('entry',esc(c.name)+' · '+c.id,'book','choice',c.i)).join('')+a.map(s=>b('found',esc(s.name)+'　'+s.id+' · '+room(s.room),'user','choice',s.id)).join('')||empty('无匹配结果')
}


function setDraft(a,k,v){
    const x=v===''?(a.scores[k]===-2?-2:-1):/^\d{1,3}$/.test(v)&&Number(v)<=100?Number(v):null
    if(x===null)throw Error(`${a.id} 的${cs[k].name}需要填入 0–100 的整数`)
    const key=cellKey(a.id,k)
    if(x===a.scores[k])draft.delete(key)
    else draft.set(key,x)
}
function pasteMatrix(text,start=0,col=0,byId=false){
    const keep=new Map(draft)
    try{
        const lines=text.replace(/\r/g,'').replace(/\n$/,'').split('\n')
        const ks=indexes(),used=new Set()
        lines.forEach((line,i)=>{
            const cells=line.split('\t')
            const a=byId?shown.find(s=>s.id===cells[0].trim()):shown[start+i]
            if(byId){
                if(!a||used.has(a.id)||cells.length<2)throw Error('第 '+(i+1)+' 行学号不在当前名单、重复或缺少成绩列')
                used.add(a.id)
                cells.shift()
            }
            if(!a)throw Error('粘贴行数超出当前名单')
            cells.forEach((v,j)=>{
                const k=ks[col+j]
                if(k===undefined)throw Error('粘贴列数超出当前课程')
                setDraft(a,k,v.trim())
            })
        })
        modal.close()
        renderTable()
        toast('已填入表格，核对后点击保存修改')
    }catch(e){draft=keep;message(e.message)}
}
function pasteScores(){
    popup('粘贴成绩',`<p>从当前筛选结果的第一名学生 ${shown[0]?.id||'—'}、${esc(cs[indexes()[0]]?.name||'首门课程')} 开始。粘贴 Excel 数据时去掉表头。默认只粘贴成绩，带学号时请勾选下方选项。空白会清除对应成绩。</p><textarea name="text" required placeholder="每行一名学生，各科用制表符分隔"></textarea><label class="check"><input type="checkbox" name="byId">第一列是学号，按学号匹配，可打乱行序</label>`,f=>pasteMatrix(f.get('text'),0,0,f.has('byId')),'填入表格')
}
function applyDraft(){
    const cmds=[]
    let lost=0,add=0
    for(let [key,v] of draft){
        const [id,k]=key.split(':')
        if(typeof v!=='number')return toast(id+' 的成绩有误，请填写 0–100 的整数')
        if(v<0)lost++
        if(find(id).scores[k]===-2)add++
        cmds.push(['score',id,cs[k].id,v])
    }
    if(lost||add)ask('确认批量保存？',`共修改 ${cmds.length} 条，其中新增选课 ${add} 条，清空已有成绩 ${lost} 条。`,()=>save('批量录入成绩',cmds),'确认保存')
    else save('批量录入成绩',cmds)
}
function pasteStudents(){
    popup('批量新增学生',`<p>从 Excel 复制学号、姓名、班级、性别四列，后两列可省略。支持按此顺序粘贴逗号分隔的纯文本，不含表头。</p><textarea name="text" required placeholder="2026001,林晓,一班,女&#10;2026002,李明,二班,男"></textarea><label class="check"><input type="checkbox" name="all">为新学生勾选全部课程</label>`,f=>{
        const cmds=[],ids=new Set(d.students.map(a=>a.id))
        f.get('text').trimEnd().split(/\r?\n/).forEach((line,i)=>{
            const parts=line.split(line.includes('\t')?'\t':',').map(s=>s.trim())
            const [id,t,cl=scope??'',g='']=parts
            const gender=g?genders.indexOf(g):0
            if(parts.length>4||!t||gender<0||!/^[\w-]{1,19}$/.test(id)||ids.has(id))throw Error(`第 ${i+1} 行格式不符或学号重复`)
            ids.add(id)
            cmds.push(['student','',id,t,gender,cl])
            if(f.has('all'))for(let c of cs)cmds.push(['score',id,c.id,-1])
        })
        save('批量新增学生',cmds)
    },'确认新增')
}
function download(file,body){
    let url=URL.createObjectURL(new Blob([body],{type:'application/octet-stream'}))
    let a=document.createElement('a')
    a.href=url;a.download=file;a.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function csv(all){
    let data
    if(!all&&['analysis','course'].includes(page)){
        data=[['编号','课程','选课','已录','待录','平均分','最高分','最低分','及格率'],...cs.map(c=>[c.id,c.name,c.s.enrolled,c.s.count,c.s.missing,fmt(c.s.avg,2),fmt(c.s.max,0),fmt(c.s.min,0),pct(c.s.rate)])]
    }else{
        const students=all?d.students:shown
        const ks=all?cs.map((_,i)=>i):indexes()
        const ranks=!all?[(page==='rank'&&subject>=0?cs[subject].name:'综合')+'名次']:[]
        data=[['学号','姓名','班级','性别',...ks.map(k=>cs[k].name),'总分','均分',...ranks],...students.map(a=>[a.id,a.name,a.room,genders[a.gender],...ks.map(k=>a.scores[k]===-2?'未选':a.scores[k]===-1?'待录':a.scores[k]),fmt(a.total,0),fmt(a.avg,2),...(all?[]:[a.ranks[page==='rank'?subject+1:0]||'—'])])]
    }
    download(libs[lib]+'-'+(all?'全库成绩':pages[page][1])+'.csv',csvContent(data))
    if(draft.size)toast('仅导出已保存的数据')
}
function csvContent(data){
    const quote=x=>'"'+String(x).replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"'
    return '\uFEFF'+data.map(row=>row.map(quote).join(',')).join('\r\n')
}
function restoreFile(){
    popup('导入成绩库',`<p>导入会替换「${libs[lib]}」内全部学生、课程和成绩。原内容可在版本历史中恢复。</p><input type="file" name="file" accept=".dat,.bak" required>`,async f=>{
        const file=f.get('file')
        if(file.size>1048500)throw Error('文件超过 1 MB')
        const data=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
        if(!data.startsWith('SGMS\t2')||data.includes('\0'))throw Error('请选择 V2 格式的 .dat 文件')
        await save('导入成绩库',data,'import')
    },'确认替换',false,true)
}
const actions={
    ...examActions,...workflowActions,
    nav:goTo, toggle:()=>document.body.classList.toggle(innerWidth<=900?'expanded':'collapsed'),
    close:()=>modal.close(),reload:()=>load(),profile,search,library,
    lib:key=>{modal.close();guard(()=>load(key,null,'home',true))},
    quit:()=>ask('退出本地服务？','未保存的编辑将丢失，其他已打开的页面也将断开连接。',async()=>{
        await api('quit','yes');draft.clear()
        document.body.innerHTML='<main><h2>服务已退出</h2><p>再次使用时，Windows 请打开 GradeSystem.exe，Mac 请运行 Start-Mac.command。</p></main>'
    },'退出服务'),
    metric:key=>{metric=key;$('#bars').innerHTML=bars();document.querySelectorAll('.seg button').forEach(el=>el.classList.toggle('on',el.dataset.id===metric))},
    column:i=>{segment=+i;$('#segment').value=i;$('#donut').innerHTML=donut()},
    sort:key=>{dir=sort===key?-dir:1;sort=key;p=1;renderTable()},
    prev:()=>{p--;renderTable()},next:()=>{p++;renderTable()},
    student:id=>guard(()=>studentForm(id)),course:i=>courseForm(i===''?-1:+i),
    deleteStudent:id=>ask('删除学生？',`将移除 ${esc(find(id).name)}（${id}）及其全部成绩。`,()=>save('删除学生',[['removeStudent',id]]),'确认删除'),
    deleteCourse:k=>ask('删除全库课程？',`移除「${esc(cs[k].name)}」和全部班级关联的 ${d.students.filter(a=>a.scores[k]!==-2).length} 条选课记录及成绩。`,()=>save('删除课程',[['removeCourse',cs[k].id]]),'确认删除'),
    enroll:enrollForm,checkAll:()=>document.querySelectorAll('.roster input').forEach(x=>x.checked=true),
    uncheck:()=>document.querySelectorAll('.roster input').forEach(x=>x.checked=false),
    entry:k=>{modal.close();goTo('score',+k)},ranking:k=>goTo('rank',+k),
    marks:id=>{if(draft.size)return toast('请先保存表格内的修改');marks(id)},
    detail,found:async id=>{
        if(scope!==null&&find(id).room!==scope){
            if(draft.size)return message('请先保存修改，再跨班级查找')
            if(!await load(lib,null,page,true))return
        }
        detail(id)
    },
    moveClass,paste:pasteStudents,pasteScores,submitScores:applyDraft,
    csv:()=>csv(false),allcsv:()=>csv(true),print:()=>window.print(),
    backup:async()=>download(`${lib}-V${rev()}.dat`,await api('download',String(rev()))),
    restore:id=>ask('恢复历史版本？',`当前库会恢复为版本 ${id} 的全部内容。本次操作也会生成一个新版本。`,()=>save('恢复版本',id,'restore'),'确认恢复'),
    restoreFile
}
document.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-act]')
    if(!btn||busy||saving)return
    try{await actions[btn.dataset.act]?.(btn.dataset.id??'')}catch(err){message(err.message)}
})
modal.addEventListener('submit',async e=>{
    e.preventDefault()
    try{await formAction?.(new FormData(e.target))}catch(err){message(err.message)}
})
document.addEventListener('change',e=>{
    const el=e.target
    if(el.id==='scope'){
        const s=d.rooms[+el.value]?.name??null
        el.value=d.rooms.findIndex(r=>r.name===scope)
        guard(async()=>{const before=subject; if(await load(lib,s,page,true)&&before>=0&&before<cs.length){subject=before;draw()}})
    }
    if(el.id==='baseline'||el.id==='targetExam')refreshComparison()
    if(el.id==='comparisonCourse'){comparePage.course=el.value;refreshComparison()}
    if(el.id==='diffOrder'){comparePage.sort=el.value;comparePage.part=1;drawDiffTable()}
    if(el.id==='segment')actions.column(el.value)
    if(el.id==='trendCourse'){trendCourse=el.value;refreshTrend()}
    if(el.id==='profileCourse')refreshProfile(el.dataset.sid,el.value)
    if(el.id==='examSubject')renderExamRows()
    if(el.id==='filter'){filter=el.value;p=1;renderTable()}
    if(el.id==='subject'){subject=+el.value;sort='';p=1;renderTable()}
    if(el.id==='subject'||el.id==='filter')rememberView()
    if(el.type==='checkbox'&&/^e\d+$/.test(el.name))modal.querySelector(`[name=s${el.name.slice(1)}]`).disabled=!el.checked
})
document.addEventListener('input',e=>{
    let el=e.target
    if(el.id==='diffQuery'){comparePage.q=el.value;comparePage.part=1;drawDiffTable()}
    if(el.id==='examQuery')renderArchiveList()
    if(el.id==='examFilter')renderExamRows()
    if(el.id==='query'){query=el.value;p=1;renderTable()}
    if(el.id==='quick')results(el.value)
    if(el.dataset.a){
        let {a,k}=el.dataset,key=cellKey(a,k)
        try{setDraft(find(a),k,el.value.trim());el.classList.remove('invalid')}
        catch{draft.set(key,el.value);el.classList.add('invalid')}
        el.classList.toggle('dirty',draft.has(key));changes()
    }
})
document.addEventListener('paste',e=>{
    if(!e.target.dataset.a)return
    let data=e.clipboardData.getData('text/plain')
    if(!/[\t\r\n]/.test(data))return
    e.preventDefault()
    pasteMatrix(data,shown.indexOf(find(e.target.dataset.a)),indexes().indexOf(+e.target.dataset.k))
})
document.addEventListener('keydown',e=>{
    if(e.ctrlKey&&e.key.toLowerCase()==='k'&&!modal.open&&d){e.preventDefault();search()}
    if(e.ctrlKey&&e.key.toLowerCase()==='s'&&page==='score'&&!modal.open){e.preventDefault();applyDraft()}
    if(e.key==='Enter'&&e.target.dataset.a){
        e.preventDefault()
        const target=shown[shown.indexOf(find(e.target.dataset.a))+(e.shiftKey?-1:1)]
        if(target){
            const k=e.target.dataset.k
            const np=Math.floor(shown.indexOf(target)/50)+1
            if(np!==p){p=np;renderTable()}
            $(`[data-a="${target.id}"][data-k="${k}"]`)?.select()
        }
    }
})
window.addEventListener('beforeunload',e=>{if(draft.size){e.preventDefault();e.returnValue=true}})


load()

