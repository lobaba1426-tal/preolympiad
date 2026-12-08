export interface CountdownSnapshot {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isExpired: boolean;
  isValidDate: boolean;
}

export function computeCountdown(targetIso: string, nowMs: number = Date.now()): CountdownSnapshot {
  if (!targetIso) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true, isValidDate: false };
  }
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true, isValidDate: false };
  }

  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true, isValidDate: true };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    days,
    hours,
    minutes,
    seconds,
    isExpired: false,
    isValidDate: true,
  };
}

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export function isoToDhakaDatetimeLocal(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const dhakaDate = new Date(ms + DHAKA_OFFSET_MS);
  return dhakaDate.toISOString().slice(0, 16);
}

export function dhakaDatetimeLocalToIso(localValue: string): string {
  const trimmed = localValue.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00+06:00`;
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return '';
  return new Date(ms).toISOString();
}

