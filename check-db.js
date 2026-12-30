import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const db = new DatabaseSync(fileURLToPath(new URL('./hr.sqlite', import.meta.url)),{readOnly:true})
const queries = {
  skills: 'SELECT name FROM skills ORDER BY rowid DESC LIMIT 5',
  specialists: 'SELECT name, start, end, skills FROM specialists ORDER BY rowid DESC',
  interviews: `SELECT i.name AS candidate, i.start, s.name AS specialist, i.skills
FROM interviews AS i JOIN specialists AS s ON s.id = i.specialistId
ORDER BY i.start`
}
for (const [key, sql] of Object.entries(queries)) {
  if (process.argv[2] && process.argv[2] !== key) continue
  console.log(sql + ';')
  console.table(db.prepare(sql).all())
}
db.close()
