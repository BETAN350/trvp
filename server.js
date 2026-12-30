import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const local = path => fileURLToPath(new URL(path, import.meta.url))
const duration = Number(process.env.DURATION ?? 60)
if (!Number.isInteger(duration) || duration < 1 || duration > 1439)
  throw Error('DURATION должна быть целым числом минут от 1 до 1439')

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(Error(message), { status })
}
function nameOf(value) {
  check(typeof value === 'string' && value.trim() && value.length <= 120, 'Введите имя или название до 120 символов.')
  return value.trim().replace(/\s+/g,' ')
}
function minutes(time) {
  check(typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Укажите время в формате ЧЧ:ММ.')
  return Number(time.slice(0,2))*60 + Number(time.slice(3))
}

export function application(path = local('./hr.sqlite'), demo = true) {
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS skills(name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS specialists(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, start TEXT, end TEXT, skills TEXT);
    CREATE TABLE IF NOT EXISTS interviews(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, start TEXT, skills TEXT,
      specialistId TEXT NOT NULL REFERENCES specialists(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS settings(duration INTEGER);`)
  const run = (sql,...args) => db.prepare(sql).run(...args)
  function state() {
    const rows = table => db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()
      .map(row => ({...row,skills:JSON.parse(row.skills)}))
    return {duration, skills: db.prepare('SELECT name FROM skills ORDER BY rowid').all().map(s=>s.name),
      specialists: rows('specialists'), interviews: rows('interviews')}
  }
  // Проверка всего расписания защищает и от несовместимых изменений профиля.
  function validate() {
    const {specialists, interviews} = state()
    for (const person of specialists) {
      const schedule = interviews.filter(i=>i.specialistId === person.id)
        .sort((a,b)=>a.start.localeCompare(b.start))
      let previous
      for (const meeting of schedule) {
        const start = minutes(meeting.start)
        check(start >= minutes(person.start) && start+duration <= minutes(person.end),
          'Собеседование в '+meeting.start+' должно целиком попадать в интервал '+person.start+'–'+person.end+'.',409)
        check(!previous || minutes(previous.start)+duration <= start,
          'Пересечение по времени. Встречи в '+previous?.start+' и '+meeting.start+' нельзя провести подряд. Выберите другое время.',409)
        const matches = meeting.skills.filter(s=>person.skills.includes(s)).length
        check(matches*5 >= meeting.skills.length*4,
          'Недостаточно навыков для встречи в '+meeting.start+'. Совпадает '+matches+' из '+meeting.skills.length+', требуется не менее 80%.',409)
        previous = meeting
      }
    }
  }
  function transaction(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      action()
      validate()
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  transaction(()=>{
    if (!db.prepare('SELECT * FROM settings').get()) {
      for (const s of ['JavaScript','TypeScript','React','Node.js','HTML','CSS','Vue.js','Python','SQL','Django','Java','Spring','Docker','Go','PostgreSQL','Figma','UX/UI'])
        run('INSERT INTO skills VALUES (?)',s)
      if (demo) {
        const people = [
          ['Соколова Анна Викторовна','09:00','18:00',[0,1,2,3,4,5]],
          ['Волков Дмитрий Игоревич','10:00','19:00',[7,8,9,12,14]],
          ['Морозова Елена Олеговна','09:00','17:00',[0,1,2,4,5,6]],
          ['Кузнецов Алексей Павлович','11:00','20:00',[10,11,8,12]],
          ['Орлова Мария Сергеевна','10:00','18:00',[15,16,4,5]],
          ['Лебедев Иван Андреевич','09:00','16:00',[13,12,14,8,3]]
        ]
        const skills = state().skills
        const encode = ids => JSON.stringify(ids.map(i=>skills[i]))
        people.forEach(([name,start,end,ids],i)=>run('INSERT INTO specialists VALUES (?,?,?,?,?)','HR-00'+(i+1),name,start,end,encode(ids)))
        if (duration <= 90) for (const [i,name,start,ids] of [
          [1,'Петров Максим Олегович','10:00',[0,2]],
          [1,'Иванова Дарья Ильинична','12:30',[1,3]],
          [1,'Смирнов Павел Денисович','15:00',[0,4,5]],
          [2,'Попов Михаил Романович','11:00',[7,8]],
          [2,'Фомина Алиса Игоревна','14:00',[9,7]],
          [4,'Зайцев Кирилл Антонович','13:00',[10,11]],
          [5,'Белова Нина Петровна','10:00',[15,16]]
        ]) run('INSERT INTO interviews VALUES (?,?,?,?,?)',randomUUID(),name,start,encode(ids),'HR-00'+i)
      }
    }
    run('DELETE FROM settings')
    run('INSERT INTO settings VALUES (?)',duration)
  })

  function mutate(method, url, body) {
    const match = /^\/api\/(skills|specialists|interviews)(?:\/([\w-]+))?$/.exec(url)
    check(match,'Адрес не найден.',404)
    const [,table,id] = match
    check(id ? table !== 'skills' && ['PUT','DELETE'].includes(method) : method==='POST','Недопустимый метод.',405)
    if (id) check(db.prepare('SELECT id FROM '+table+' WHERE id=?').get(id),'Запись не найдена.',404)
    if (method==='DELETE') return run('DELETE FROM '+table+' WHERE id=?',id)
    check(body && typeof body==='object','Некорректные данные.')
    check(!Object.hasOwn(body,'id'),'ID назначается сервером и не изменяется.')
    const name = nameOf(body.name)
    const catalog = state().skills
    if (table==='skills') {
      check(!catalog.some(s=>s.toLowerCase()===name.toLowerCase()),'Такой навык уже существует.',409)
      return run('INSERT INTO skills VALUES (?)',name)
    }
    const {skills,start,end,specialistId} = body
    check(Array.isArray(skills) && skills.length && new Set(skills).size===skills.length &&
      skills.every(s=>catalog.includes(s)),'Выберите навыки из справочника без повторений.')
    const from = minutes(start)
    const fields = {name,start,skills:JSON.stringify(skills)}
    if (table==='specialists') {
      check(minutes(end)>from,'Конец рабочего интервала должен быть позже начала.')
      fields.end = end
    } else {
      check(typeof specialistId==='string' && db.prepare('SELECT id FROM specialists WHERE id=?').get(specialistId),'Выберите специалиста.')
      fields.specialistId = specialistId
    }
    const keys = Object.keys(fields)
    if (id) run(`UPDATE ${table} SET ${keys.map(k=>k+'=?')} WHERE id=?`,...Object.values(fields),id)
    else run(`INSERT INTO ${table}(id,${keys}) VALUES (?,${keys.map(()=>'?')})`,randomUUID(),...Object.values(fields))
  }

  const assets = {'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/app.js':['app.js','text/javascript']}
  return createServer(async (req,res)=>{
    const send = (status,data,type='application/json')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'})
      res.end(type==='application/json'?JSON.stringify(data):data)
    }
    try {
      const url = req.url.split('?')[0]
      if (req.method==='GET') {
        if (url==='/api/state') return send(200,state())
        check(Object.hasOwn(assets,url),'Адрес не найден.',404)
        const [file,type] = assets[url]
        return send(200,readFileSync(local('./public/'+file)),type)
      }
      let raw=''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw+=chunk
        check(raw.length<=65536,'Слишком большой запрос.',413)
      }
      let body
      try { body=JSON.parse(raw||'{}') } catch { check(false,'Ошибка JSON.') }
      transaction(()=>mutate(req.method,url,body))
      send(req.method==='POST'?201:200,state())
    } catch(e) {
      if (!e.status) console.error(e)
      send(e.status||500,{error:e.status?e.message:'Ошибка сервера.'})
    }
  }).on('close',()=>db.close())
}
if (import.meta.main) {
  const port = Number(process.env.PORT || 3011)
  application().listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
}
