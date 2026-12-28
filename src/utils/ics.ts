import { addDays, format, parseISO } from 'date-fns';
import { RecurringTransaction } from '../types';
import { billDayOf, isLive } from './recurring';

/** Bills that can go in a calendar: unfinished money going out, including transfers such as card payments. */
export const calendarBills = (items: RecurringTransaction[]): RecurringTransaction[] =>
  items.filter((r) => isLive(r) && r.type !== 'income');

const escapeText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);

/** Lines may be at most 75 bytes long. Longer ones continue on a new line that starts with a space. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      parts.push(current);
      current = ' ';
      size = 1;
    }
    current += char;
    size += bytes;
  }
  return [...parts, current].join('\r\n');
}

/** Calendars skip months without a 29th, 30th or 31st, so those use the last day that exists instead. */
function repeatRule(item: RecurringTransaction): string {
  const { frequency } = item;
  const month = Number(item.nextDueDate.slice(5, 7));
  const day = billDayOf(item);
  const lastOf = `BYMONTHDAY=${[28, 29, 30, 31].filter((d) => d <= day).join(',')};BYSETPOS=-1`;
  if (frequency === 'monthly' && day > 28) return `FREQ=MONTHLY;${lastOf}`;
  if (frequency === 'yearly' && month === 2 && day === 29) return `FREQ=YEARLY;BYMONTH=2;${lastOf}`;
  return `FREQ=${frequency.toUpperCase()}`;
}

const endRule = ({ paymentsLeft, endDate }: RecurringTransaction): string =>
  paymentsLeft !== undefined ? `;COUNT=${paymentsLeft}` : endDate ? `;UNTIL=${endDate.replace(/-/g, '')}` : '';

/** The repeat rule of a bill, with its end if it has one. */
export const recurrenceRule = (item: RecurringTransaction): string => `${repeatRule(item)}${endRule(item)}`;

/**
 * A calendar file with one repeating all-day event per bill and a reminder at 9 am the day before.
 * Event IDs stay the same, so importing a newer file updates the events in calendars that support it.
 */
export function buildBillsCalendar(
  items: RecurringTransaction[],
  now: Date,
  describe: (item: RecurringTransaction) => { summary: string; description: string }
): string {
  const day = (date: Date) => format(date, 'yyyyMMdd');
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const events = calendarBills(items).flatMap((item) => {
    const start = parseISO(item.nextDueDate);
    const { summary, description } = describe(item);
    return [
      'BEGIN:VEVENT',
      `UID:${escapeText(item.id)}@trackwise`,
      `DTSTAMP:${stamp}`,
      `SEQUENCE:${item.rev ?? 0}`,
      `DTSTART;VALUE=DATE:${day(start)}`,
      `DTEND;VALUE=DATE:${day(addDays(start, 1))}`,
      `RRULE:${recurrenceRule(item)}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(summary)}`,
      'TRIGGER:-PT15H',
      'END:VALARM',
      'END:VEVENT',
    ];
  });
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TrackWise//Recurring Bills//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}
