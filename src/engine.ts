export type Member = { name: string; zone: string; from: string; to: string; days: number[] }
export type Mode = 'fair' | 'overlap'
export type Plan = {
  title: string
  date: string
  duration: number
  step: number
  mode: Mode
  people: Member[]
}
export type Wall = { date: string; minute: number; day: number; offset: number }
export type Transition = { before: Wall; after: Wall; delta: number; at: number }
export type Local = { start: Wall; end: Wall; outside: number; transitions: Transition[] }
export type Slot = {
  minute: number
  start: number
  end: number
  local: Local[]
  full: number
  shared: number
  lost: number
  worst: number
  squared: number
  middle: number
}
export type Schedule = { plan: Plan; slots: Slot[]; ranked: Slot[]; changes: Transition[][] }
export const pad = (n: number) => String(n).padStart(2, '0')
export const clock = (n: number) => pad(Math.floor(n / 60)) + ':' + pad(n % 60)
export const offset = (n: number) => 'UTC' + (n < 0 ? '−' : '+') + clock(Math.abs(n))
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + 'Z'
const MIN = 60000
export function readClock(s: string) {
  if (typeof s !== 'string' || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s))
    throw Error('时间须采用 HH:MM 格式。')
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
}
function label(v: unknown, k: string, max: number) {
  if (typeof v !== 'string' || !v.trim() || v.length > max || /[\u0000-\u001F\u007F]/u.test(v))
    throw Error(k + '须为 1 到 ' + max + ' 个字符的单行文本。')
  return v.trim()
}
function formatter(zone: string) {
  if (!/^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(zone) || /^[+-]/.test(zone))
    throw Error('需要 IANA 时区名称。')
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      calendar: 'iso8601',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    throw Error('运行环境无法识别时区 ' + zone)
  }
}
export function validate(raw: unknown): Plan {
  const p = raw as Plan
  if (
    typeof p?.date !== 'string' ||
    !/^20\d\d-\d\d-\d\d$/.test(p.date) ||
    !Number.isFinite(Date.parse(p.date)) ||
    new Date(p.date).toISOString().slice(0, 10) !== p.date
  )
    throw Error('请选择 2000 到 2099 年的有效日期。')
  if (![15, 30, 45, 60, 90, 120].includes(p.duration) || ![15, 30, 60].includes(p.step))
    throw Error('不支持的时长或采样步长。')
  if (!['fair', 'overlap'].includes(p.mode)) throw Error('未知的排序方式。')
  if (!Array.isArray(p.people) || p.people.length < 1 || p.people.length > 10)
    throw Error('支持 1 到 10 名参与者。')
  const people = p.people.map((m, i) => {
    const name = label(m?.name, '成员 ' + (i + 1) + ' 的姓名', 36),
      zone = label(m.zone, '时区', 80)
    formatter(zone)
    readClock(m.from)
    readClock(m.to)
    if (
      !Array.isArray(m.days) ||
      m.days.length > 7 ||
      new Set(m.days).size !== m.days.length ||
      m.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)
    )
      throw Error('工作日用 1 至 7 的不重复整数表示。')
    return { name, zone, from: m.from, to: m.to, days: [...m.days] }
  })
  return {
    title: label(p.title, '会议名称', 100),
    date: p.date,
    duration: p.duration,
    step: p.step,
    mode: p.mode,
    people,
  }
}
function wallAt(ms: number, fmt: Intl.DateTimeFormat): Wall {
  const fields: Record<string, string> = {}
  for (const part of fmt.formatToParts(ms)) if (part.type !== 'literal') fields[part.type] = part.value
  const date = fields.year + '-' + fields.month + '-' + fields.day
  const midnight = Date.UTC(+fields.year, +fields.month - 1, +fields.day)
  const minute = (Number(fields.hour) % 24) * 60 + Number(fields.minute)
  return {
    date,
    minute,
    day: new Date(midnight).getUTCDay() || 7,
    offset: (midnight - ms) / MIN + minute,
  }
}
export function localTime(ms: number, zone: string) {
  return wallAt(Math.floor(ms / MIN) * MIN, formatter(zone))
}

// The shift belongs to the weekday on which it started, including the
// after-midnight segment. Equal endpoints denote a full wall-clock day.
export function availability(w: Wall, from: number, to: number, days: Set<number>) {
  const length = (to - from + 1440) % 1440 || 1440
  const elapsed = (w.minute - from + 1440) % 1440
  const weekday = w.minute < from ? (w.day === 1 ? 7 : w.day - 1) : w.day
  const active = elapsed < length && days.has(weekday)
  const edge = active ? Math.round((1000 * Math.abs(2 * elapsed + 1 - length)) / length) : 1000
  return { active, edge }
}
function prefix(values: number[]) {
  const result = [0]
  for (const v of values) result.push(result.at(-1)! + v)
  return result
}
export function rank(a: Slot, b: Slot, mode: Mode) {
  const priority =
    mode === 'fair'
      ? a.worst - b.worst || a.lost - b.lost || a.squared - b.squared || b.shared - a.shared
      : b.shared - a.shared || a.lost - b.lost || a.worst - b.worst || a.squared - b.squared
  return priority || a.middle - b.middle || a.minute - b.minute
}
export function plan(raw: unknown): Schedule {
  const p = validate(raw),
    origin = Date.parse(p.date + 'T00:00:00Z')
  const span = 1440 - p.step + p.duration
  // Project every UTC minute first; never invent a local time on a skipped
  // hour, and never collapse two identical readings on a repeated hour.
  const walls = new Map<string, Wall[]>()
  const changes: Transition[][] = []
  const profiles = p.people.map((person) => {
    const from = readClock(person.from),
      to = readClock(person.to),
      days = new Set(person.days)
    if (!walls.has(person.zone)) {
      const fmt = formatter(person.zone)
      walls.set(
        person.zone,
        Array.from({ length: span + 1 }, (_, i) => wallAt(origin + i * MIN, fmt)),
      )
    }
    const readings = walls.get(person.zone)!
    const events: Transition[] = []
    const free: number[] = [],
      margin: number[] = []
    readings.forEach((value, t) => {
      if (t && value.offset !== readings[t - 1].offset)
        events.push({
          at: t,
          before: readings[t - 1],
          after: value,
          delta: value.offset - readings[t - 1].offset,
        })
      const state = availability(value, from, to, days)
      free.push(Number(state.active))
      margin.push(state.edge)
    })
    changes.push(events)
    return { readings, free, available: prefix(free), margin: prefix(margin), events }
  })
  const common = prefix(
    Array.from({ length: span }, (_, i) => Number(profiles.every((row) => row.free[i]))),
  )
  const slots: Slot[] = []
  for (let t = 0; t < 1440; t += p.step) {
    const end = t + p.duration
    let middle = 0
    const local = profiles.map(({ readings, available, margin, events }) => {
      middle += margin[end] - margin[t]
      return {
        start: readings[t],
        end: readings[end],
        outside: p.duration - (available[end] - available[t]),
        transitions: events.filter((e) => t < e.at && e.at <= end),
      }
    })
    const lost = local.reduce((s, m) => s + m.outside, 0)
    const worst = Math.max(...local.map((m) => m.outside))
    const squared = local.reduce((s, m) => s + m.outside ** 2, 0)
    const full = local.filter((m) => !m.outside).length
    slots.push({
      minute: t,
      start: origin + t * MIN,
      end: origin + end * MIN,
      local,
      full,
      lost,
      worst,
      squared,
      middle,
      shared: common[end] - common[t],
    })
  }
  return { plan: p, slots, ranked: [...slots].sort((a, b) => rank(a, b, p.mode)), changes }
}
