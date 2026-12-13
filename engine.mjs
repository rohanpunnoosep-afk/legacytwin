export const base={shipOn:'receipt',returnDays:0,overdue:'none',limit:null}
export const proposed=(days,limit=null)=>({shipOn:'request',returnDays:days,overdue:'review',limit})
export const kinds=['Dock Mini','Studio Hub','Arc keyboard','Pulse mouse','Iris display','Wave headset']
export const prices=[89,159,129,59,449,199]
export const seedStock=[18,12,22,14,9,16]
export const catalog=kinds.map((name,i)=>({name,price:prices[i],stock:seedStock[i]}))
export const cases=Array.from({length:1000},(_,i)=>{
 const k=(i*5+Math.floor(i/11))%6
 return {id:'SO-'+(4811+i),product:kinds[k],value:prices[k],sku:k,replacement:i<120,received:i%23===8?null:i%12===1?18+i%17:3+((i*17+Math.floor(i/7))%10),transit:1+(i*7)%3,day:Math.floor(i*0.75)}
})
export function parseRequest(s){
 const q=s.trim().toLowerCase()
 if(!/replace|replacement|exchange|return|swap|warranty|rma/.test(q)||!/(ship|send|dispatch|deliver|advance|instant|immediate|first|before|right away|upfront|express)/.test(q)||/after (?:we |the )?(?:receive|receipt|return)|don.t|never ship|do not|charge (?:the )?customer|refund/.test(q))throw Error('Try a request to ship replacements before returns. You can include a return window and a price cap, for example “up to $150”.')
 const days=Number(q.match(/(\d+)[ -]*days?/)?.[1]??30)
 const amount=q.match(/(?:\$|usd\s*)(\d[\d,]*)|(?:up to|at most|maximum of|limit of)\s+(\d[\d,]*)/)
 const limit=amount?Number((amount[1]||amount[2]).replaceAll(',','')):null
 if(limit!==null&&(!Number.isInteger(limit)||limit<1||limit>100000)||days<1||days>90)throw Error('Use 1–90 days and a whole dollar cap from $1 to $100,000.')
 return proposed(days,limit)
}
export function validate(policy,expected){
 if(!policy||typeof policy!=='object'||Array.isArray(policy)||Object.keys(policy).length!==4||!Object.keys(expected).every(k=>policy[k]===expected[k])||!Number.isInteger(policy.returnDays)||policy.returnDays<1||policy.returnDays>90||policy.overdue!=='review'||policy.shipOn!=='request'||(policy.limit!==null&&(!Number.isInteger(policy.limit)||policy.limit<1||policy.limit>100000)))throw Error('Policy failed owner constraints.')
 return proposed(policy.returnDays,policy.limit)
}
export function route(o,rule){
 const instant=o.replacement&&rule.shipOn==='request'&&(rule.limit==null||o.value<=rule.limit)
 const dispatch=(!o.replacement||instant)?0:o.received
 const review=instant&&(o.received==null||o.received>rule.returnDays)
 return {instant,dispatch,arrival:dispatch==null?null:dispatch+o.transit,review,amount:review?o.value:0}
}
export function replay(rule){
 const rows=cases.map(o=>({...o,old:route(o,base),next:route(o,rule)}))
 const relevant=rows.filter(o=>o.replacement)
 const comparable=relevant.filter(o=>o.old.arrival!=null&&o.next.arrival!=null)
 function stats(key){
  const total=comparable.reduce((t,o)=>t+o[key].arrival,0)
  const exposure=relevant.reduce((t,o)=>t+o[key].amount,0)
  let peak=0
  for(let i=0;i<90;i++)peak=Math.max(peak,relevant.filter(o=>o[key].instant&&o.day<=i&&(o.received===null||o.day+o.received>i)).length)
  return {mean:+(total/comparable.length).toFixed(1),exposure,peak,alerts:relevant.filter(o=>o[key].review).length,instant:relevant.filter(o=>o[key].instant).length,pending:relevant.filter(o=>o[key].dispatch==null).length}
 }
 const old=stats('old'),next=stats('next')
 const unchanged=rows.filter(o=>!o.replacement&&JSON.stringify(o.old)===JSON.stringify(o.next)).length
 const checks=[
  ['Standard orders untouched',unchanged===rows.length-relevant.length],
  ['Eligible orders ship immediately',relevant.every(o=>o.next.dispatch===((rule.limit===null||o.value<=rule.limit)?0:o.received))],
  ['Overdue returns go to review',relevant.every(o=>o.next.review===(o.next.instant&&(o.received==null||o.received>rule.returnDays)))],
  ['Return deadline is inclusive',!route({...cases[0],value:1,received:rule.returnDays},rule).review&&route({...cases[0],value:1,received:rule.returnDays+1},rule).review],
  ['At least one case qualifies',next.instant>0]]
 return {old,next,unchanged,checks,passed:checks.every(c=>c[1]),comparable:comparable.length}
}
export function execute(orders,id,policy,action){
 const o=cases.find(c=>c.id===id)
 if(!o?.replacement)throw Error('Select a replacement order.')
 const prev=orders[id]
 if(action==='open'){
  if(prev)throw Error('This case already exists.')
  const instant=route(o,policy).instant
  if(instant&&inventory(orders,o.sku)<1)throw Error('No stock available.')
  return {...orders,[id]:{state:instant?'shipped':'waiting',policy,sku:o.sku,amount:instant?o.value:0,day:0,shipped:instant,instant}}
 }
 if(!prev||prev.state==='closed')throw Error('No open case.')
 if(action==='overdue'&&prev.state==='shipped')return {...orders,[id]:{...prev,state:'review',day:prev.policy.returnDays+1}}
 if(action==='receive'){
  if(!prev.shipped&&inventory(orders,o.sku)<1)throw Error('No stock available.')
  return {...orders,[id]:{...prev,state:'closed',shipped:true,amount:0}}
 }
 throw Error('Invalid transition.')
}
export function inventory(orders,sku){
 return seedStock[sku]-Object.values(orders).filter(o=>o.shipped&&o.sku===sku).length
}

