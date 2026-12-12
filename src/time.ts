import { config } from './config';

/** Calendar date (YYYY-MM-DD) of a timestamp in the configured timezone. */
export function localDate(ms: number, timeZone = config.timezone): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
}

/** First day (YYYY-MM-01) of the month containing the timestamp. */
export function monthStart(ms: number): string {
  return localDate(ms).slice(0, 7) + '-01';
}

export function monthName(ms: number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: config.timezone, month: 'long', year: 'numeric',
  }).format(new Date(ms));
}

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** Discord timestamp markup; renders in each viewer's local time and updates live. */
export function discordTime(ms: number, style: 'R' | 't' | 'f' = 'R'): string {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}
