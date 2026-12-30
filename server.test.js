import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DURATION='60'
const {application}=await import('./server.js')
const employee={name:'Иванов Иван Иванович',start:'09:00',end:'18:00',skills:['React','SQL','CSS','HTML']}
async function setup(t,path=':memory:') {
  const server=application(path,false).listen(0,'127.0.0.1')
  await once(server,'listening')
  const close=()=>new Promise(resolve=>server.close(resolve))
  t.after(()=>server.listening?close():undefined)
  async function api(url='state',method='GET',body,status=method==='POST'?201:200) {
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+url,{method,body:JSON.stringify(body)})
    const data=await response.json()
    assert.equal(response.status,status,data.error)
    return data
  }
  const add=async (p=employee)=>(await api('specialists','POST',p)).specialists.at(-1).id
  return {api,close,add}
}
const meeting=specialistId=>({name:'Петров Пётр',specialistId,start:'09:00',skills:[...employee.skills,'Python']})

test('Справочник, дубликаты и неизменяемый ID',async t=>{
  const {api,add}=await setup(t)
  await api('skills','POST',{name:'Kotlin'})
  await api('skills','POST',{name:' kotlin '},409)
  const id=await add({...employee,skills:['Kotlin']})
  await api('specialists/'+id,'PUT',{...employee,id:'changed'},400)
  assert.equal((await api('specialists/'+id,'PUT',employee)).specialists[0].id,id)
})
test('Ровно 80% разрешено, 75% запрещено',async t=>{
  const {api,add}=await setup(t)
  const m=meeting(await add())
  const id=(await api('interviews','POST',m)).interviews[0].id
  await api('interviews/'+id,'PUT',{...m,skills:m.skills.slice(1)},409)
  await api('interviews/'+id,'PUT',{...m,id:'new'},400)
  assert.deepEqual((await api()).interviews,[{...m,id}])
})
test('Границы рабочего дня, соседние интервалы и пересечение на минуту',async t=>{
  const {api,add}=await setup(t)
  const m=meeting(await add())
  for(const start of ['09:00','10:00','17:00']) await api('interviews','POST',{...m,start})
  for(const start of ['08:59','10:59','17:01','09:00']) await api('interviews','POST',{...m,start},409)
  assert.equal((await api()).interviews.length,3)
})
test('Перенос, занятый специалист, отмена несовместимых изменений и удаление',async t=>{
  const {api,add}=await setup(t)
  const a=await add(), b=await add({...employee,name:'Орлов Олег'})
  const id=(await api('interviews','POST',meeting(a))).interviews[0].id
  const other=(await api('interviews','POST',meeting(b))).interviews[1].id
  await api('interviews/'+id,'PUT',meeting(b),409)
  await api('interviews/'+other,'DELETE')
  const moved=await api('interviews/'+id,'PUT',meeting(b))
  assert.equal(moved.interviews[0].specialistId,b)
  await api('specialists/'+b,'PUT',{...employee,start:'09:01'},409)
  await api('specialists/'+b,'PUT',{...employee,skills:['Go']},409)
  assert.deepEqual(await api(),moved)
  assert.equal((await api('specialists/'+b,'DELETE')).interviews.length,0)
})
test('Проверка полей',async t=>{
  const {api}=await setup(t)
  for(const fields of [{name:' '},{start:'24:00'},{end:'08:00'},{skills:[]},{skills:['SQL','SQL']},{skills:['???']}])
    await api('specialists','POST',{...employee,...fields},400)
  await api('interviews','POST',meeting('unknown'),400)
})
test('Повторное открытие SQLite сохраняет расписание',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'trvp011-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const path=join(dir,'test.sqlite')
  const first=await setup(t,path)
  const before=await first.api('interviews','POST',meeting(await first.add()))
  await first.close()
  const second=await setup(t,path)
  assert.deepEqual(await second.api(),before)
  await second.close()
})
