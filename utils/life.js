function dateText(now = new Date()) {
  const pad = n => ('0' + n).slice(-2)
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())
}
function progress(birthday, years, today = dateText()) {
  if (!birthday || birthday > today || !years) return null
  const [y, m, d] = birthday.split('-').map(Number)
  const start = Date.UTC(y, m - 1, d)
  const end = Date.UTC(y + Number(years), m - 1, d)
  const elapsed = Date.parse(today + 'T00:00:00Z') - start
  const age = Number(today.slice(0, 4)) - y - (today.slice(5) < birthday.slice(5) ? 1 : 0)
  return { age, days: elapsed / 86400000, percent: Math.min(100, elapsed * 100 / (end - start)).toFixed(2) }
}
module.exports = { dateText, progress }
