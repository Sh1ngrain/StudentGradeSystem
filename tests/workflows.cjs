'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const lib=require('../web/exceljs.min.js')
const code=fs.readFileSync(path.join(__dirname,'../web/workflows.js'),'utf8')
let bytes
const {exportBook,readScores,parseCSV,inspectScores,diffRows,diffFilter,exportDiff}=new Function('lib','excel','download',code+
    '\nexcelReady=Promise.resolve(excel);const libs={demo:"演示库"};return {exportBook,readScores,parseCSV,inspectScores,diffRows,diffFilter,exportDiff:s=>{comparePage=s;return exportComparison()}}'
)('demo',lib,(name,data)=>{bytes=data})

const courses=[{id:'C01',name:'C语言'},{id:'M01',name:'高数'}]
const students=[
    {id:'001',name:'甲',room:'一班',scores:[0,-1],enrolled:2,avg:-1,ranks:[0,2,0]},
    {id:'002',name:'乙',room:'二班',scores:[80,-2],enrolled:1,avg:80,ranks:[1,1,0]}
]
async function test(){
    const hdr=['学号','姓名','班级','[C01] C语言','[M01] 高数']
    const template=[hdr,['001','甲','一班','',''],['002','乙','二班','','未选']]
    await exportBook('测试','成绩录入',template,true)
    const book=new lib.Workbook()
    await book.xlsx.load(bytes)
    const sheet=book.worksheets[0]
    assert.equal(sheet.getCell('A2').value,'001')
    assert.equal(sheet.getCell('A2').numFmt,'@')
    assert.deepEqual(sheet.getCell('E2').dataValidation.formulae,[0,100])
    sheet.getCell('E2').value=0
    sheet.getCell('D3').value=75
    sheet.getCell('E3').value=99
    const file=async()=>new File([await book.xlsx.writeBuffer()],'表.xlsx')
    const {label,table}=await readScores(await file())
    assert.equal(label,'成绩录入')
    const inspect=(t,...options)=>inspectScores(t,students,courses,...options)
    const safe=inspect(table)
    assert.deepEqual(safe.changes.map(x=>[x.id,x.code,x.score]),[['001','M01',0]])
    assert.equal(safe.skipped,2)
    const full=inspect(table,true,true)
    assert.deepEqual([full.updated,full.added,full.changes.length],[1,1,3])
    sheet.getCell('D3').value={formula:'1+1',result:2}
    await assert.rejects(readScores(await file()),/公式/)
    await assert.rejects(readScores(new File(['bad'],'表.xlsx')),/工作簿/)
    await assert.rejects(readScores(new File(['bad'],'表.xls')),/请选择/)
    sheet.state='hidden'
    book.addWorksheet('第二张').addRows(template)
    assert.equal((await readScores(await file())).label,'第二张')
    console.log('PASS Excel 模板、数据校验、首张可见表、零分、公式与无效文件')
    const csv='\uFEFF高数,姓名,学号,C语言\r\n,乙,002,81\r\n"90",甲,001,65'
    const text=await readScores(new File([csv],'表.csv'))
    assert.deepEqual(inspect(text.table).changes.map(x=>x.id),['001'])
    assert.equal(inspect(text.table,true).changes.length,3)
    assert.deepEqual(parseCSV('"张,三","李""四"'),[['张,三','李"四']])
    assert.deepEqual(parseCSV('学号\tC01\n002\t85')[1],['002','85'])
    assert.throws(()=>parseCSV('"a'),/未闭合/)
    assert.throws(()=>inspect([['学号','高数','M01']]),/两次/)
    assert.throws(()=>inspect([['学号','未知']]),/无法确定/)
    const bad=inspect(parseCSV('学号,姓名,C01\n001,甲,101\n001,甲,88\n003,,0\n002,甲,1'))
    assert.deepEqual(bad.issues.map(x=>x[0]),[2,3,4,5])
    console.log('PASS CSV、TSV、乱序匹配、姓名与学号核对、保护已有成绩和选课')
    const left={courses,students}
    const right={courses:[...courses].reverse(),students:[
        {...students[0],scores:[70,90],avg:80,ranks:[2,1,1]},
        {...students[1],scores:[-2,75],avg:75,ranks:[3,0,2]}
    ]}
    const all=diffRows(left,right,'',null)
    assert.deepEqual(all.map(x=>x.change),[null,-5])
    assert.equal(all[0].reason,'成绩未录齐')
    assert.equal(all.filter(x=>diffFilter(x,'same')).length,0)
    const single=diffRows(left,right,'C01',null)
    assert.deepEqual(single.map(x=>[x.change,x.rank]),[[90,1],[-5,-1]])
    assert.equal(diffRows(right,left,'C01','二班')[0].change,5)
    right.students[1].scores[0]=60
    assert.equal(diffRows(left,right,'',null)[1].reason,'两次选课不同')
    right.students[0].name='丙'
    assert.equal(diffRows(left,right,'C01',null)[0].change,null)
    right.students.pop()
    assert.equal(diffRows(left,right,'C01',null)[1].change,null)
    await exportDiff({list:single,visible:single.filter(x=>diffFilter(x,'down')),label:'C语言',left:'前',right:'后'})
    const out=new lib.Workbook()
    await out.xlsx.load(bytes)
    const tab=out.worksheets[0]
    assert.equal(tab.rowCount,2)
    assert.deepEqual(tab.getRow(2).values.slice(1,11),['002','乙','二班','C语言',80,75,-5,1,2,-1])
    console.log('PASS 考试对比、班级筛选、课程顺序、名次变化、不可比记录和筛选后导出')
}
test().catch(e=>{console.error(e.stack.split('\n').slice(0,6).join('\n'));process.exitCode=1})

