import fs from 'node:fs'
import assert from 'node:assert/strict'

const titles = new Map(`1913:2 李慕玄与陆瑾各自拜师
1927:1 李慕玄求助无根生
1927:2 无根生与左若童交手
1927:3 似冲与澄真下山寻法
1927-1930:1 三一门追问苑金贵
1930:2 无根生约各派相见
1930:3 无根生独赴龙虎山
1940:3 全性协助唐门行动
1945:6 端木瑛回乡探亲
2013:1 龚庆潜入龙虎山
2013-2014:1 吕欢身亡与吕良出逃
2015:6 炁体源流传闻引来天下会
2015:14 吕慈和王蔼约见张楚岚
2015:21 罗天大醮后全性攻山
2015:22 冯宝宝遇见巴伦与夏柳青
2015:23 陆玲珑与枳瑾花遭围攻
2015:24 陆瑾与张灵玉遭遇苑陶
2015:25 张之维以净心咒唤醒陆瑾
2015:27 龚庆与吕良夺取田晋中的记忆
2015:28 老天师赶回后山
2015:35 张之维下山清剿全性
2015:36 张灵玉被逐出师门
2015:37 锡林郭勒草原之约
2015:38 哪都通与十佬劝阻张之维
2015:60 王也以乱金柝牵制马仙洪
2015:65 赵方旭与张楚岚谈冯宝宝身世
2015:88 吕良重返全性
2015:93 张楚岚会面唐妙兴
2015:94 唐门引出全性
2015:96 夏柳青透露许新下落
2015:130 徐四带来李慕玄的消息
2015:136 全性代表为李慕玄送行
2015:143 吕良以双全手为条件调遣全性
2015:151 八奇技事务小组潜入谈判现场
2015:152 吕良率众夜袭吕家村
2015:158 张楚岚一行掩护吕良撤退`.split('\n').map(line=>line.split(' ')))

export function loadTimeline(docs){
 const file='data/异人档案时间线原数据.json'
 const raw=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
 const mtime=fs.statSync(file).mtimeMs
 const seen=new Set()
 for(const [i,r] of raw.entries()){
  const {sYear:y,iSort:sort,sYrIds:people,sWordIds:topics,sChapter:chapter,sEventDesc:text}=r
  assert(Array.isArray(y)&&[1,2].includes(y.length)&&y.every(Number.isInteger)&&y.at(-1)>=y[0]&&y.at(-1)-y[0]<500)
  assert(Number.isInteger(sort)&&Array.isArray(people)&&Array.isArray(topics)&&text.trim())
  const key=y.join('-')+':'+sort
  assert(!seen.has(key),'重复年表键 '+key)
  seen.add(key)
  const years=Array.from({length:y.at(-1)-y[0]+1},(_,n)=>String(y[0]+n))
  const label=y.join('–')+'年'
  const title=label+' · '+(titles.get(key)||text.slice(0,18))
  assert(!docs.has(title),title)
  const links=[...new Set([...people,...topics])].filter(t=>docs.has(t))
  const body=['# '+title,'## 官网事件原文',text,'## 档案信息','人物：'+people.join('、'),'关联词条：'+topics.join('、'),'篇章：'+(chapter||'原数据未标注'),'原序号：'+sort+' · 原文件第 '+(i+1)+' 条','来源更新：'+r.sUpdateDate+' · 标题为编辑概括'].join('\n\n')
  docs.set(title,{title,type:'剧情时间线',kind:'游戏官方',file,body,links,years,people,topics,chapter,
   tags:['剧透',...people,...topics,...years,...(chapter?[chapter]:[])],sources:['官网异人档案年表'],used:[],
   eventKey:key,yearLabel:label,order:i+1,mtime,sourceUpdated:r.sUpdateDate})
 }
}
