export const BRASILIA_TIMEZONE = 'America/Sao_Paulo';

interface BrasiliaParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
}

export function getBrasiliaParts(input: Date | string | number = new Date()): BrasiliaParts {
  const date = input instanceof Date ? input : new Date(input);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: BRASILIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const partsMap: Record<string, string> = {};
  for (const part of formatter.formatToParts(safeDate)) {
    if (part.type !== 'literal') {
      partsMap[part.type] = part.value;
    }
  }

  const rawHour = partsMap.hour || '00';
  const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');

  return {
    year: partsMap.year || '2026',
    month: (partsMap.month || '01').padStart(2, '0'),
    day: (partsMap.day || '01').padStart(2, '0'),
    hour,
    minute: (partsMap.minute || '00').padStart(2, '0'),
    second: (partsMap.second || '00').padStart(2, '0'),
  };
}

/** Retorna YYYY-MM-DD no fuso oficial de Brasília (America/Sao_Paulo) */
export function getBrasiliaDateISO(input?: Date | string | number): string {
  const p = getBrasiliaParts(input);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Retorna DD/MM/YYYY no fuso oficial de Brasília (America/Sao_Paulo) */
export function getBrasiliaDateBR(input?: Date | string | number): string {
  const p = getBrasiliaParts(input);
  return `${p.day}/${p.month}/${p.year}`;
}

/** Retorna HH:mm no fuso oficial de Brasília (America/Sao_Paulo) */
export function getBrasiliaTimeHM(input?: Date | string | number): string {
  const p = getBrasiliaParts(input);
  return `${p.hour}:${p.minute}`;
}

/** Retorna HH:mm:ss no fuso oficial de Brasília (America/Sao_Paulo) */
export function getBrasiliaTimeHMS(input?: Date | string | number): string {
  const p = getBrasiliaParts(input);
  return `${p.hour}:${p.minute}:${p.second}`;
}

/** Retorna YYYY-MM no fuso oficial de Brasília (America/Sao_Paulo) */
export function getBrasiliaYearMonth(input?: Date | string | number): string {
  const p = getBrasiliaParts(input);
  return `${p.year}-${p.month}`;
}

function normalizeDateToISO(dateStr?: string): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split('/');
    return `${y}-${m}-${d}`;
  }
  return trimmed.slice(0, 10);
}

function normalizeTimeToHM(timeStr?: string): string {
  if (!timeStr) return '';
  const trimmed = timeStr.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export interface FutureValidationResult {
  isFuture: boolean;
  nowDateISO: string;
  nowDateBR: string;
  nowTimeHM: string;
  message?: string;
}

/**
 * Verifica se a data/hora informada está à frente do horário oficial atual de Brasília.
 * Bloqueia lançamentos futuros (ex: 23:45 de hoje quando ainda são 11:04).
 */
export function validateNotFutureBrasilia(
  dateStr?: string,
  timeStr?: string
): FutureValidationResult {
  const nowDateISO = getBrasiliaDateISO();
  const nowDateBR = getBrasiliaDateBR();
  const nowTimeHM = getBrasiliaTimeHM();

  const cleanDate = normalizeDateToISO(dateStr);
  const cleanTime = normalizeTimeToHM(timeStr);

  if (cleanDate && cleanDate > nowDateISO) {
    const [y, m, d] = cleanDate.split('-');
    const cleanDateBR = y && m && d ? `${d}/${m}/${y}` : cleanDate;
    return {
      isFuture: true,
      nowDateISO,
      nowDateBR,
      nowTimeHM,
      message: `Bloqueado: a data ${cleanDateBR} ainda não chegou (hoje em Brasília: ${nowDateBR}).`,
    };
  }

  if (cleanDate === nowDateISO && cleanTime && cleanTime > nowTimeHM) {
    return {
      isFuture: true,
      nowDateISO,
      nowDateBR,
      nowTimeHM,
      message: `Bloqueado: o horário ${cleanTime} ainda não chegou (agora em Brasília: ${nowTimeHM}).`,
    };
  }

  return {
    isFuture: false,
    nowDateISO,
    nowDateBR,
    nowTimeHM,
  };
}

/**
 * Garante que nenhuma data/hora futura seja persistida caso ultrapasse o horário atual de Brasília.
 */
export function clampToBrasiliaNow(
  dateStr?: string,
  timeStr?: string
): { date: string; hora: string; wasClamped: boolean } {
  const check = validateNotFutureBrasilia(dateStr, timeStr);
  const cleanDate = normalizeDateToISO(dateStr) || check.nowDateISO;
  const cleanTime = normalizeTimeToHM(timeStr) || check.nowTimeHM;

  if (check.isFuture) {
    return {
      date: check.nowDateISO,
      hora: check.nowTimeHM,
      wasClamped: true,
    };
  }

  return {
    date: cleanDate,
    hora: cleanTime,
    wasClamped: false,
  };
}
