import { clock, offset, type Slot, type Plan } from './engine.ts'
const stamp = (ms: number) =>
  new Date(ms).toISOString().slice(0, 19).replaceAll('-', '').replaceAll(':', '') + 'Z'
export const escapeText = (text: string) =>
  text
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, '\\$&')
export function fold(line: string) {
  const encoder = new TextEncoder()
  let width = 0,
    result = ''
  for (const ch of line) {
    const size = encoder.encode(ch).length
    if (width + size > 75) {
      result += '\r\n '
      width = 1
    }
    result += ch
    width += size
  }
  return result
}
export function calendar(config: Plan, slot: Slot) {
  const description = config.people
    .map((p, i) => {
      const { start, end, outside } = slot.local[i]
      return `${p.name} · ${p.zone} · ${start.date} ${clock(start.minute)} ${offset(start.offset)} → ${end.date} ${clock(end.minute)} ${offset(end.offset)} · ${outside} min outside shift`
    })
    .join('\n')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ShiftMosaic//Meeting Planner 0.1//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + crypto.randomUUID() + '@shiftmosaic.invalid',
    'DTSTAMP:' + stamp(Date.now()),
    'DTSTART:' + stamp(slot.start),
    'DTEND:' + stamp(slot.end),
    'SUMMARY:' + escapeText(config.title),
    'DESCRIPTION:' + escapeText(description),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}
