const $ = s=>document.querySelector(s)
const paths = {
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M9 15l2 2 4-4',
  users:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3.3a4 4 0 0 1 0 7.5M17 14a5 5 0 0 1 5 5v2',
  layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  plus:'M12 5v14M5 12h14', search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  edit:'M15 5l4 4M4 16L17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1z',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  move:'M3 7h17l-4-4m4 14H3l4 4M3 17l4-4M20 7l-4 4', close:'M6 6l12 12M6 18L18 6'
}
const icon = key=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon))
const esc = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const mins = t=>Number(t.slice(0,2))*60+Number(t.slice(3))
const fmt = m=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':')
const tags = skills=>skills.map(s=>`<span class="tag">${esc(s)}</span>`).join('')
const action = (act,key,label,id='')=>`<button type="button" class="tool ${key}" data-act="${act}" data-id="${id}" title="${label}" aria-label="${label}">${icon(key)}</button>`
let data, selected, timer
const person = ()=>data.specialists.find(p=>p.id===selected)
const meetings = id=>data.interviews.filter(i=>i.specialistId===id).sort((a,b)=>a.start.localeCompare(b.start))
function notify(message) {
  clearTimeout(timer)
  $('#toast').textContent=message
  $('#toast').hidden=false
  timer=setTimeout(()=>$('#toast').hidden=true,3200)
}
async function request(path,method='GET',body) {
  const response=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const result=await response.json()
  if (!response.ok) throw Error(result.error)
  data=result
}
function list() {
  const q=$('#query').value.trim().toLowerCase()
  $('#list').innerHTML=data.specialists.filter(p=>[p.name,p.id,...p.skills].join(' ').toLowerCase().includes(q))
    .map(p=>`<button data-act="select" data-id="${p.id}" class="row ${p.id===selected?'chosen':''}">
      <span class="info">${esc(p.name)}<small>${p.start} – ${p.end}</small></span>
      <span class="number" title="Количество собеседований">${meetings(p.id).length}</span></button>`).join('') || '<p class="empty">Специалисты не найдены</p>'
}
function timeline(p,items) {
  const start=mins(p.start), length=mins(p.end)-start
  const position = t=>100*(t-start)/length
  const blocks=items.map(i=>`<button type="button" data-act="meeting" data-id="${i.id}"
    aria-label="Изменить встречу в ${i.start}" title="${esc(i.name)} · ${i.start}–${fmt(mins(i.start)+data.duration)}"
    style="left:${position(mins(i.start))}%;width:${100*data.duration/length}%"></button>`).join('')
  const marks=[]
  const step = length <= 60 ? 10 : length <= 300 ? 30 : length <= 660 ? 60 : 120
  for(let t=start+step; t<start+length; t+=step) {
    if (position(t)<93) marks.push(`<span style="left:${position(t)}%">${fmt(t)}</span>`)
  }
  return `<div class="timeline"><div class="line"><strong>Рабочее время</strong>
    <div class="legend">Свободно <span>Занято</span></div></div>
    <div class="track" style="--step:${100*step/length}%">${blocks}</div>
    <div class="ticks"><span>${p.start}</span>${marks.join('')}<span>${p.end}</span></div></div>`
}
function render() {
  if (!person()) selected=data.specialists[0]?.id
  $('#count').textContent=data.specialists.length
  list()
  const p=person()
  if (!p) {
    $('#detail').innerHTML='<p class="empty">Добавьте специалиста, чтобы назначить собеседование.</p>'
    return
  }
  const items=meetings(p.id)
  $('#detail').innerHTML=`<article><div class="profile">
    <div class="info"><h2>${esc(p.name)}</h2><small>ID  ${p.id}</small></div>
    <div class="actions">${action('person','edit','Изменить специалиста',p.id)}${action('removePerson','trash','Удалить специалиста',p.id)}</div></div>
    <div class="tags">${tags(p.skills)}</div>${timeline(p,items)}</article>
    <article class="schedule"><div class="line"><div><h2>Назначенные встречи <small>${items.length}</small></h2>
    <small>Длительность — ${data.duration} мин</small></div>
    <button class="primary" data-act="meeting">${icon('plus')}Назначить</button></div>
    ${items.length?`<div class="entry labels"><span>Время</span><span>Соискатель</span><span>Навыки</span><span>Действия</span></div>
    ${items.map(i=>`<div class="entry"><time>${i.start} – ${fmt(mins(i.start)+data.duration)}</time><strong>${esc(i.name)}</strong>
    <div class="tags">${tags(i.skills)}</div><div class="actions">${action('move','move','Передать другому специалисту',i.id)}${action('meeting','edit','Изменить собеседование',i.id)}${action('removeMeeting','trash','Удалить собеседование',i.id)}</div></div>`).join('')}`:'<p class="empty">Пока нет назначенных собеседований</p>'}</article>`
}
$('#query').oninput=list
const dialog=$('dialog'), form=$('form')
function modal(title,content,submit,save,danger=false) {
  $('#fields').innerHTML=`<div class="line"><h2>${title}</h2>${action('cancel','close','Закрыть')}</div>`+content
  $('footer').innerHTML=`<button type="button" data-act="cancel">Отмена</button><button class="primary ${danger?'danger':''}">${submit}</button>`
  $('[role=alert]').hidden=true
  form.onsubmit=async e=>{
    e.preventDefault()
    const button=$('footer .primary')
    button.disabled=true
    const values=new FormData(form)
    try {
      await save(Object.fromEntries(values),values.getAll('skills'))
      dialog.close()
      render()
      notify(danger?'Запись удалена':'Изменения сохранены')
    } catch (error) {
      $('[role=alert]').textContent=error.message
      $('[role=alert]').hidden=false
      $('[role=alert]').scrollIntoView({block:'nearest'})
    } finally { button.disabled=false }
  }
  dialog.showModal()
}
const input=(title,name,value='',type='text')=>`<label>${title}<input required name="${name}" type="${type}" maxlength="120" value="${esc(value)}"></label>`
function edit(isPerson,id,transfer=false) {
  const table=isPerson?'specialists':'interviews'
  const item=data[table].find(x=>x.id===id)
  const title=isPerson?(id?'Изменить специалиста':'Новый специалист'):transfer?'Передать собеседование':id?'Изменить собеседование':'Назначить собеседование'
  const options=data.specialists.map(p=>`<option value="${p.id}" ${p.id===selected?'selected':''}>${esc(p.name)} · ${p.start}–${p.end}</option>`).join('')
  let start=isPerson?'09:00':person().start
  if (!isPerson && !id) for (const i of meetings(selected)) {
    if (mins(start)+data.duration<=mins(i.start)) break
    start=fmt(mins(i.start)+data.duration)
  }
  modal(title,`${item?`<small>ID · ${id}</small>`:''}
    ${input(isPerson?'ФИО сотрудника':'ФИО соискателя','name',item?.name)}
    ${isPerson?'':`<label>Специалист<select name="specialistId">${options}</select></label>`}
    <div class="times">${input(isPerson?'Доступен с':'Начало встречи','start',item?.start||start,'time')}
      ${isPerson?input('До','end',item?.end||'18:00','time'):`<small>Длительность — ${data.duration} мин</small>`}</div>
    <label>Навыки</label><div class="tags choices">${data.skills.map(s=>`<label><input type="checkbox" name="skills" value="${esc(s)}" ${item?.skills.includes(s)?'checked':''}><span class="tag">${esc(s)}</span></label>`).join('')}</div>
    ${isPerson?'':'<small id="match"></small>'}`,id?'Сохранить':isPerson?'Добавить':'Назначить',async (values,skills)=>{
      const old=data.specialists.length
      await request(table+(id?'/'+id:''),id?'PUT':'POST',{...values,skills})
      selected=isPerson?(id||data.specialists[old].id):values.specialistId
      $('#query').value=''
    })
  form.onchange=isPerson?null:()=>{
    const p=data.specialists.find(p=>p.id===$('select').value)
    const skills=new FormData(form).getAll('skills')
    const n=skills.filter(s=>p.skills.includes(s)).length
    $('#match').textContent=skills.length?`Совпадает ${n} из ${skills.length} навыков · ${Math.floor(100*n/skills.length)}% (нужно 80%)`:'Выберите навыки соискателя. Требуется совпадение от 80%.'
  }
  form.onchange?.()
  if (transfer) $('select').focus()
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]')
  if (!button) return
  const {act,id}=button.dataset
  if (act==='cancel') return dialog.close()
  if (!data) return
  form.onchange=null
  switch(act) {
    case 'home': $('#query').value=''; list(); break
    case 'select': selected=id; render(); break
    case 'catalog':
      modal('Справочник навыков',`<div class="tags">${tags(data.skills)}</div>${input('Новый навык','name')}`,'Добавить',v=>request('skills','POST',v))
      break
    case 'person': case 'meeting': case 'move': edit(act==='person',id,act==='move');break
    case 'removePerson': case 'removeMeeting': {
      const employee=act==='removePerson'
      const table=employee?'specialists':'interviews'
      const item=data[table].find(x=>x.id===id)
      modal(employee?'Удалить специалиста?':'Удалить собеседование?',`<p>${esc(item.name)} · ${item.start}</p>${employee?`<p>Вместе с профилем будут удалены все его собеседования (${meetings(id).length}).</p>`:''}`,'Удалить',()=>request(table+'/'+id,'DELETE'),true)
    }
  }
})
request('state').then(render).catch(()=>$('#detail').textContent='Не удалось загрузить данные. Проверьте запуск сервера и обновите страницу.')