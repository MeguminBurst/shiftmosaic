import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  plan,
  clock,
  localTime,
  validate,
  availability,
  readClock,
  iso,
  type Plan,
} from '../src/engine.ts'
import { calendar, fold, escapeText } from '../src/calendar.ts'
import { team, fall, spring, balance } from '../src/examples.ts'
const best = (p: Plan) => plan(p).ranked[0]
test('Four cities have three fully covered windows', () => {
  const { slots, ranked } = plan(team)
  assert.equal(slots.length, 96)
  assert.deepEqual(
    ranked.slice(0, 3).map((s) => [clock(s.minute), s.full, s.shared, s.lost]),
    [
      ['12:00', 4, 60, 0],
      ['12:15', 4, 60, 0],
      ['12:30', 4, 60, 0],
    ],
  )
  assert.equal(ranked[3].shared, 45)
  assert.equal(iso(slots.at(-1)!.end), '2027-04-15T00:45Z')
})
test('Spring forward removes nonexistent local minutes', () => {
  const winner = best(spring),
    ny = winner.local[0]
  assert.equal(iso(winner.start), '2027-03-14T06:30Z')
  assert.equal(winner.shared, 60)
  assert.deepEqual([ny.start.minute, ny.end.minute, ny.transitions[0].delta], [90, 210, 60])
  assert.equal(winner.local[1].start.day, 6)
})
test('Repeated wall readings remain two instants', () => {
  const winner = best(fall),
    ny = winner.local[0]
  assert.equal(winner.shared, 60)
  assert.deepEqual(
    [ny.start.minute, ny.end.minute, ny.start.offset, ny.end.offset, ny.transitions[0].delta],
    [90, 90, -240, -300, -60],
  )
  assert.equal(winner.end - winner.start, 3600000)
})
test('Fold spanning an unavailable interval must inspect interior minutes', () => {
  const model = plan({ ...fall, people: [{ ...fall.people[0], from: '01:30', to: '02:00' }] })
  const slot = model.slots.find((s) => s.minute === 330)!
  assert.equal(slot.lost, 30)
  assert.equal(slot.shared, 30)
})
test('Offsets can change by half an hour', () => {
  const { changes } = plan({
    ...team,
    date: '2027-04-03',
    people: [{ ...team.people[0], zone: 'Australia/Lord_Howe' }],
  })
  assert.equal(changes[0][0].delta, -30)
  assert.equal(localTime(Date.UTC(2027, 0, 1), 'Asia/Kathmandu').offset, 345)
})
test('Skipped local date in Apia', () => {
  const t = Date.parse('2011-12-30T10:00Z')
  assert.equal(localTime(t - 60000, 'Pacific/Apia').date, '2011-12-29')
  assert.equal(localTime(t, 'Pacific/Apia').date, '2011-12-31')
})
test('Sunday shift crosses into Monday, end excluded', () => {
  const active = (time: string) =>
    availability(localTime(Date.parse(time), 'UTC'), 1320, 360, new Set([7])).active
  assert.ok(active('2027-04-11T22:00Z'))
  assert.ok(active('2027-04-12T05:59Z'))
  assert.ok(!active('2027-04-12T06:00Z'))
  assert.ok(!active('2027-04-12T22:00Z'))
})
test('Whole day shift and empty workweek', () => {
  const w = localTime(Date.parse('2027-04-12T05:59Z'), 'UTC')
  assert.ok(availability(w, 360, 360, new Set([7])).active)
  assert.ok(!availability(w, 360, 360, new Set([1])).active)
  assert.equal(best({ ...team, people: [{ ...team.people[0], days: [] }] }).lost, 60)
})
test('Competing objectives produce different Pareto choices', () => {
  const summarize = (p: Plan) => {
    const s = best(p)
    return [clock(s.minute), s.shared, s.worst, s.lost]
  }
  assert.deepEqual(summarize(balance), ['12:30', 0, 30, 90])
  assert.deepEqual(summarize({ ...balance, mode: 'overlap' }), ['15:45', 0, 60, 60])
})
test('Invalid configurations fail early', () => {
  for (const raw of [
    null,
    {},
    ...['2023-02-29', '1999-01-01', '2027-14-07', '2027-3-7'].map((date) => ({ ...team, date })),
    { ...team, step: 10 },
    { ...team, people: [] },
    { ...team, mode: 'silent' },
    { ...team, title: 'Name\nDTSTART:foo' },
  ])
    assert.throws(() => validate(raw))
  for (const value of [
    { zone: 'Not/Valid' },
    { zone: '+02' },
    { name: '' },
    { days: [1, 1] },
    { days: [0] },
    { days: [8] },
    { to: '24:00' },
    { from: '9:00' },
  ])
    assert.throws(() => validate({ ...team, people: [{ ...team.people[0], ...value }] }))
  assert.equal(validate({ ...team, date: '2024-02-29' }).date, '2024-02-29')
  assert.equal(readClock('23:59'), 1439)
})
test('Unicode folding counts bytes including continuation spaces', () => {
  const line = 'SUMMARY:' + '月 🌕'.repeat(100)
  const folded = fold(line)
  for (const piece of folded.split('\r\n')) assert.ok(Buffer.byteLength(piece) <= 75)
  assert.equal(folded.replaceAll('\r\n ', ''), line)
  assert.equal(escapeText('a,b;c\\d\r\nx'), 'a\\,b\\;c\\\\d\\nx')
})
test('Calendar preserves UTC event boundaries across folds and uses new UIDs', () => {
  const s = best(fall)
  const event = calendar(fall, s)
  assert.match(event, /DTSTART:20271107T053000Z\r\nDTEND:20271107T063000Z/)
  assert.match(event, /END:VCALENDAR\r\n$/)
  assert.notEqual(event.match(/UID:.+/)![0], calendar(fall, s).match(/UID:.+/)![0])
  assert.ok(event.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
})
test('Independent UTC shift oracle checks all 2,016 starts over 36 seeded scenarios', () => {
  let seed = 17
  const rand = (n: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % n
  }
  let checked = 0
  for (let i = 0; i < 36; i++) {
    const step = [15, 30, 60][i % 3]
    const people = Array.from({ length: 3 }, (_, j) => ({
      name: 'P' + j,
      zone: 'UTC',
      from: clock(rand(1440)),
      to: clock(rand(1440)),
      days: [1, 2, 3, 4, 5, 6, 7].filter(() => rand(3) > 0),
    }))
    const date = iso(Date.UTC(2027, 3, 1 + i)).slice(0, 10)
    const { slots, plan: p } = plan({
      ...team,
      people,
      step,
      date,
      duration: [15, 30, 45, 60, 90, 120][rand(6)],
    })
    const windows = people.map((person) => {
      const intervals = []
      for (let d = -1; d <= 1; d++) {
        const day = Date.parse(date) + d * 86400000
        if (!person.days.includes(new Date(day).getUTCDay() || 7)) continue
        const start = Date.parse(iso(day).slice(0, 10) + 'T' + person.from + 'Z')
        let end = Date.parse(iso(day).slice(0, 10) + 'T' + person.to + 'Z')
        if (end <= start) end += 86400000
        intervals.push([start, end])
      }
      return intervals
    })
    for (const s of slots) {
      const lost = [0, 0, 0]
      let shared = 0
      for (let minute = 0; minute < p.duration; minute++) {
        const t = s.start + minute * 60000
        let all = true
        windows.forEach((list, j) => {
          if (!list.some(([a, b]) => a <= t && t < b)) {
            all = false
            lost[j]++
          }
        })
        if (all) shared++
      }
      assert.equal(s.shared, shared)
      assert.deepEqual(
        s.local.map((r) => r.outside),
        lost,
      )
      checked++
    }
  }
  assert.equal(checked, 2016)
})
test('CLI supports JSON ranking, UTC selection, ICS and invalid-grid errors', () => {
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ['dist/shiftmosaic.mjs', 'examples/fall.json', ...args], {
      encoding: 'utf8',
    })
  assert.equal(JSON.parse(cli('--limit=3').stdout).slots.length, 3)
  assert.equal(JSON.parse(cli('--at=06:45').stdout).slots[0].start, '2027-11-07T06:45Z')
  assert.match(cli('--ics').stdout, /DTSTART:20271107T053000Z/)
  assert.equal(cli('--at=06:02').status, 1)
  assert.equal(cli('--limit=0').status, 1)
})
