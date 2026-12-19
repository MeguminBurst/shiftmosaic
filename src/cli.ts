import { readFileSync, statSync } from 'node:fs'
import { team } from './examples.ts'
import { iso, clock, offset, plan, readClock } from './engine.ts'
import { calendar } from './calendar.ts'
function run() {
  let input: unknown = team,
    wantsICS = false,
    at: number | undefined,
    count = 5,
    file = ''
  for (const arg of process.argv.slice(2)) {
    if (arg === '--help') {
      console.log('node dist/shiftmosaic.mjs [plan.json] [--at=HH:MM] [--limit=5] [--ics]')
      return
    }
    if (arg === '--ics') wantsICS = true
    else if (arg.startsWith('--at=')) at = readClock(arg.slice(5))
    else if (arg.startsWith('--limit=')) {
      count = Number(arg.slice(8))
      if (!Number.isInteger(count) || count < 1 || count > 96) throw Error('结果上限须为 1 到 96。')
    } else if (!arg.startsWith('-') && !file) file = arg
    else throw Error('未知参数。使用 --help 查看帮助。')
  }
  if (file) {
    const meta = statSync(file)
    if (!meta.isFile() || meta.size > 100000) throw Error('需要 100 KB 以内的方案文件。')
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)))
  }
  const model = plan(input),
    { ranked, plan: p } = model
  const slot = at === undefined ? ranked[0] : model.slots.find((s) => s.minute === at)
  if (!slot) throw Error('选择的 UTC 时刻不符合步长。')
  if (wantsICS) {
    process.stdout.write(calendar(p, slot))
    return
  }
  const slots = (at === undefined ? ranked.slice(0, count) : [slot]).map((s) => ({
    rank: ranked.indexOf(s) + 1,
    start: iso(s.start),
    end: iso(s.end),
    sharedMinutes: s.shared,
    fullyInShift: s.full,
    worstOutsideMinutes: s.worst,
    totalOutsideMinutes: s.lost,
    participants: s.local.map((m, i) => ({
      name: p.people[i].name,
      zone: p.people[i].zone,
      start: m.start.date + ' ' + clock(m.start.minute) + ' ' + offset(m.start.offset),
      end: m.end.date + ' ' + clock(m.end.minute) + ' ' + offset(m.end.offset),
      outside: m.outside,
      offsetChanges: m.transitions.map((e) => e.delta),
    })),
  }))
  console.log(JSON.stringify({ plan: p, candidates: ranked.length, slots }, null, 2))
}
try {
  run()
} catch (e) {
  process.stderr.write((e as Error).message.replace(/[\p{Cc}\p{Cf}]/gu, ' ') + '\n')
  process.exitCode = 1
}
