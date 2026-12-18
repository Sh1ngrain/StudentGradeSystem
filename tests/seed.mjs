import {mkdirSync,writeFileSync} from 'node:fs'
const base=new URL('../data/',import.meta.url)
mkdirSync(new URL('large/',base),{recursive:true})
// 固定种子，重新生成完全相同的虚构样本。不会覆盖 SQLite 数据。
let seed=202612
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const names='陈林周谢许王苏杨黄吴方李刘罗张徐沈江秦温郑赵何宋陆梁叶唐顾胡'
const given='子安 一诺 浩然 沐阳 宇航 雨晴 明远 知夏 星辰 清越 嘉宁 若曦 景行 言希 舒雅 俊杰 思源 云帆 安然 博文 梓萱 诗涵 亦凡 晨曦 奕宁 语桐 逸晨 林溪 知行 嘉树'.split(' ')
const courses=['C语言程序设计','高等数学','大学英语','大学物理','线性代数','数据结构','物联网导论','工程制图']
const roster=Array.from({length:240},(_,i)=>{
    const group=Math.floor(i/30)
    const room=['物联','计科','软件','电子'][group>>1]+' 0'+(1+group%2)+' 班'
    const name=names[(i*7)%30]+given[(i*11+group)%30]
    return {id:String(20260001+i),name,room,gender:1+(i%2),level:55+random()*38+(group%3)*1.5,
        growth:(random()-.37)*3.4,bias:courses.map(()=>random()*16-8)}
})
for(let t=0;t<6;t++){
    const lines=['SGMS\t2','COURSES\t8',...courses.map((c,k)=>'C\tK0'+(k+1)+'\t'+c),'STUDENTS\t240']
    roster.forEach((a,i)=>{
        const scores=courses.map((_,k)=>{
            if(k>5 && (i+k)%5===0)return -2
            if(t===5 && (i*8+k)%67===3)return -1
            const value=a.level+a.growth*(t-2)+a.bias[k]+[2,-4,4,-2,0,-1,3,1][k]+(random()+random()-1)*12
            return Math.min(100,Math.max(0,Math.round(value)))
        })
        lines.push(['S',a.id,a.name,a.gender,a.room,...scores].join('\t'))
    })
    writeFileSync(new URL(t===5?'large.dat':'large/'+(t+1)+'.dat',base),lines.join('\n')+'\nEND\n')
}
