import test from 'node:test'
import assert from 'node:assert/strict'
import {createLab} from './board.mjs'
import {cases,base,proposed,parseRequest,execute,inventory,route,replay,validate} from './engine.mjs'
test('baseline, eligibility and timing',()=>{
 assert.equal(replay(proposed(30)).unchanged,880)
 assert.equal(replay(proposed(14)).next.alerts>replay(proposed(30)).next.alerts,true)
 assert.equal(replay(proposed(14,10)).passed,false)
 assert.equal(route(cases[0],proposed(14,89)).instant,true)
 assert.equal(route(cases[0],proposed(14,88)).instant,false)
 assert.deepEqual(parseRequest('Send replacements immediately up to $150 with a 14 day window'),proposed(14,150))
 assert.throws(()=>validate({...base,returnDays:14},proposed(14)))
 assert.throws(()=>parseRequest('Raise prices'))
})
test('cases are idempotent, use their original policy and do not oversell',()=>{
 const id=cases[0].id
 let orders=execute({},id,proposed(30),'open')
 assert.equal(inventory(orders,0),17)
 assert.throws(()=>execute(orders,id,base,'open'))
 orders=execute(orders,id,base,'overdue')
 assert.equal(orders[id].day,31)
 orders=execute(orders,id,base,'receive')
 assert.equal(orders[id].amount,0);assert.equal(inventory(orders,0),17)
 assert.throws(()=>execute(orders,id,base,'receive'))
 orders=execute({},id,base,'open')
 assert.equal(inventory(orders,0),18)
 assert.equal(execute(orders,id,proposed(14),'receive')[id].instant,false)
 const empty=Object.fromEntries(Array.from({length:18},(_,i)=>[i,{sku:0,shipped:true}]))
 assert.throws(()=>execute(empty,id,proposed(14),'open'))
})
test('SDK claims, block, review, approve and rollback',async()=>{
 const lab=createLab({memory:true,generator:async(q,rule)=>({rule,source:'test',instruction:'sample'})})
 try{
  const {id,tasks}=await lab.intake('Send replacements first')
  assert.equal(tasks[3].state,'blocked')
  await assert.rejects(lab.change(id,'approve'))
  const r=await lab.change(id,'build',{days:14})
  assert.equal(r.tasks[5].claimed,true)
  assert.equal(r.stage,'review')
  assert.equal((await lab.change(id,'approve')).stage,'approved')
  assert.equal((await lab.change(id,'rollback')).stage,'rolledback')
 }finally{await lab.close()}
})
test('bad policy cannot reach approval',async()=>{
 const lab=createLab({memory:true,generator:async()=>({rule:base})})
 try{
  const {id}=await lab.intake('Ship replacements now')
  assert.equal((await lab.change(id,'build',{days:14})).stage,'failed')
  await assert.rejects(lab.change(id,'approve'))
  assert.equal((await lab.change(id,'discard')).stage,'discarded')
 }finally{await lab.close()}
})

