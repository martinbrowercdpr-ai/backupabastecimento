import { FuelingEntry, Vehicle } from '../types';

export const MAX_VALID_HODOMETRO = 1_500_000; // 1.500.000 km máximo realista para cavalo
export const MAX_VALID_HORIMETRO = 100_000; // 100.000 h máximo realista para Thermo King
export const MAX_SINGLE_TRIP_KM = 25_000; // Salto máximo aceito em um único abastecimento
export const MAX_SINGLE_TRIP_HOURS = 1_000; // Salto máximo de horas em um único abastecimento

export interface MeterValidationResult {
  isBlocked: boolean;
  reason?: string;
  suggestedHodometro?: number;
  suggestedHorimetro?: number;
  swapToHodometro?: number;
}

/**
 * Tenta detectar se o frentista digitou Hodômetro + Horímetro colados no mesmo campo.
 * Ex: "2459505120" -> Hodômetro 245950 + Horímetro 5120
 */
export function tryDetectConcatenatedMeters(
  rawHodometro: number,
  lastValidHodometro?: number
): { hodometro: number; horimetro: number } | null {
  if (!rawHodometro || rawHodometro <= MAX_VALID_HODOMETRO) return null;
  const str = String(Math.floor(rawHodometro));
  if (str.length < 8 || str.length > 12) return null;

  // Tenta dividir em 6 dígitos + resto, ou 5 dígitos + resto
  const splitLengths = lastValidHodometro && lastValidHodometro > 0
    ? [String(Math.floor(lastValidHodometro)).length, 6, 5]
    : [6, 5];

  for (const len of splitLengths) {
    if (len < 4 || len >= str.length - 1) continue;
    const partHod = parseInt(str.slice(0, len), 10);
    const partHor = parseInt(str.slice(len), 10);

    if (
      partHod >= 1_000 &&
      partHod <= MAX_VALID_HODOMETRO &&
      partHor > 0 &&
      partHor <= MAX_VALID_HORIMETRO
    ) {
      if (lastValidHodometro && lastValidHodometro > 0) {
        const diff = partHod - lastValidHodometro;
        if (diff >= -500 && diff <= MAX_SINGLE_TRIP_KM) {
          return { hodometro: partHod, horimetro: partHor };
        }
      } else {
        return { hodometro: partHod, horimetro: partHor };
      }
    }
  }

  return null;
}

/**
 * Verifica se um hodômetro isolado é claramente inválido/bugado
 */
export function isBuggedHodometroValue(hodometro: number, previousValidHodometro?: number): boolean {
  if (!hodometro || hodometro <= 0) return false;
  if (hodometro > MAX_VALID_HODOMETRO) return true;
  if (
    previousValidHodometro &&
    previousValidHodometro > 0 &&
    previousValidHodometro <= MAX_VALID_HODOMETRO &&
    hodometro - previousValidHodometro > MAX_SINGLE_TRIP_KM
  ) {
    return true;
  }
  return false;
}

/**
 * Verifica se um horímetro isolado é claramente inválido/bugado
 */
export function isBuggedHorimetroValue(horimetro: number, previousValidHorimetro?: number): boolean {
  if (!horimetro || horimetro <= 0) return false;
  if (horimetro > MAX_VALID_HORIMETRO) return true;
  if (
    previousValidHorimetro &&
    previousValidHorimetro > 0 &&
    previousValidHorimetro <= MAX_VALID_HORIMETRO &&
    horimetro - previousValidHorimetro > MAX_SINGLE_TRIP_HOURS
  ) {
    return true;
  }
  return false;
}

/**
 * Valida Hodômetro e Horímetro antes de salvar um lançamento ou edição.
 */
export function validateMeterInputs(params: {
  hodometro: number;
  horimetro: number;
  lastValidHodometro?: number;
  lastValidHorimetro?: number;
}): MeterValidationResult {
  const { hodometro, horimetro, lastValidHodometro, lastValidHorimetro } = params;

  const safeLastHod =
    lastValidHodometro && lastValidHodometro <= MAX_VALID_HODOMETRO ? lastValidHodometro : 0;
  const safeLastHor =
    lastValidHorimetro && lastValidHorimetro <= MAX_VALID_HORIMETRO ? lastValidHorimetro : 0;

  // 1. Hodômetro acima do teto absoluto (ex: 10.000.000+ por digitação colada)
  if (hodometro > MAX_VALID_HODOMETRO) {
    const split = tryDetectConcatenatedMeters(hodometro, safeLastHod);
    if (split) {
      return {
        isBlocked: true,
        reason: `BLOQUEADO: Hodômetro (${hodometro.toLocaleString('pt-BR')}) inválido. Parece que Hodômetro (${split.hodometro.toLocaleString('pt-BR')} km) e Horímetro (${split.horimetro.toLocaleString('pt-BR')} h) foram digitados juntos!`,
        suggestedHodometro: split.hodometro,
        suggestedHorimetro: split.horimetro,
      };
    }
    return {
      isBlocked: true,
      reason: `BLOQUEADO: Hodômetro (${hodometro.toLocaleString('pt-BR')} km) excede o máximo permitido (${MAX_VALID_HODOMETRO.toLocaleString('pt-BR')} km). Verifique se o horímetro foi digitado junto.`,
    };
  }

  // 2. Salto irreal de hodômetro em um único abastecimento
  if (hodometro > 0 && safeLastHod > 0 && hodometro - safeLastHod > MAX_SINGLE_TRIP_KM) {
    const diff = hodometro - safeLastHod;
    return {
      isBlocked: true,
      reason: `BLOQUEADO: Salto absurdo de +${diff.toLocaleString('pt-BR')} km no Hodômetro em relação ao último lançamento (${safeLastHod.toLocaleString('pt-BR')} km). Confira o painel ou se digitou o horímetro junto.`,
    };
  }

  // 3. Horímetro acima do teto absoluto (ex: hodômetro digitado no campo do horímetro)
  if (horimetro > MAX_VALID_HORIMETRO) {
    return {
      isBlocked: true,
      reason: `BLOQUEADO: Horímetro (${horimetro.toLocaleString('pt-BR')} h) excede o máximo permitido (${MAX_VALID_HORIMETRO.toLocaleString('pt-BR')} h). Esse valor parece ser de Hodômetro (KM) digitado no campo errado!`,
      swapToHodometro: horimetro <= MAX_VALID_HODOMETRO ? horimetro : undefined,
    };
  }

  // 4. Salto irreal de horímetro em um único abastecimento
  if (horimetro > 0 && safeLastHor > 0 && horimetro - safeLastHor > MAX_SINGLE_TRIP_HOURS) {
    const diff = horimetro - safeLastHor;
    return {
      isBlocked: true,
      reason: `BLOQUEADO: Salto absurdo de +${diff.toLocaleString('pt-BR')} horas no Horímetro em relação ao último lançamento (${safeLastHor.toLocaleString('pt-BR')} h).`,
    };
  }

  return { isBlocked: false };
}

/**
 * Identifica se um lançamento já salvo possui hodômetro ou horímetro bugado
 * considerando teto absoluto e mediana/histórico da placa.
 */
export function buildPlateBaselineMap(entries: FuelingEntry[]): {
  medianHodByPlate: Map<string, number>;
  medianHorByPlate: Map<string, number>;
} {
  const hodLists = new Map<string, number[]>();
  const horLists = new Map<string, number[]>();

  entries.forEach((e) => {
    const p = (e.placa || '').trim().toUpperCase();
    const pc = (e.placaCarreta || '').trim().toUpperCase();
    const hod = Number(e.hodometro) || 0;
    const hor = Number(e.horimetro) || 0;

    if (p && hod > 0 && hod <= MAX_VALID_HODOMETRO) {
      if (!hodLists.has(p)) hodLists.set(p, []);
      hodLists.get(p)!.push(hod);
    }
    const horKey = pc || p;
    if (horKey && hor > 0 && hor <= MAX_VALID_HORIMETRO) {
      if (!horLists.has(horKey)) horLists.set(horKey, []);
      horLists.get(horKey)!.push(hor);
    }
  });

  const median = (arr: number[]) => {
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  };

  const medianHodByPlate = new Map<string, number>();
  hodLists.forEach((arr, k) => medianHodByPlate.set(k, median(arr)));

  const medianHorByPlate = new Map<string, number>();
  horLists.forEach((arr, k) => medianHorByPlate.set(k, median(arr)));

  return { medianHodByPlate, medianHorByPlate };
}

export function isEntryMeterBugged(
  entry: FuelingEntry,
  baselines?: { medianHodByPlate: Map<string, number>; medianHorByPlate: Map<string, number> }
): { buggedHodometro: boolean; buggedHorimetro: boolean; reason?: string } {
  const hod = Number(entry.hodometro) || 0;
  const hor = Number(entry.horimetro) || 0;
  const p = (entry.placa || '').trim().toUpperCase();
  const pc = (entry.placaCarreta || '').trim().toUpperCase();

  let buggedHodometro = hod > MAX_VALID_HODOMETRO;
  let buggedHorimetro = hor > MAX_VALID_HORIMETRO;

  if (!buggedHodometro && hod > 0 && baselines && p) {
    const med = baselines.medianHodByPlate.get(p);
    if (med && med > 0 && Math.abs(hod - med) > 250_000) {
      buggedHodometro = true;
    }
  }

  if (!buggedHorimetro && hor > 0 && baselines) {
    const med = baselines.medianHorByPlate.get(pc || p);
    if (med && med > 0 && Math.abs(hor - med) > 20_000) {
      buggedHorimetro = true;
    }
  }

  let reason: string | undefined;
  if (buggedHodometro && buggedHorimetro) {
    reason = 'Hodômetro e Horímetro com valores bugados';
  } else if (buggedHodometro) {
    reason = `Hodômetro bugado (${hod.toLocaleString('pt-BR')} km)`;
  } else if (buggedHorimetro) {
    reason = `Horímetro bugado (${hor.toLocaleString('pt-BR')} h)`;
  }

  return { buggedHodometro, buggedHorimetro, reason };
}

/**
 * Limpa lançamentos bugados (separa se for colado, ou zera o campo inválido) e retorna entradas saneadas.
 */
export function sanitizeEntryMeters(
  entry: FuelingEntry,
  baselines: { medianHodByPlate: Map<string, number>; medianHorByPlate: Map<string, number> }
): { sanitized: FuelingEntry; changed: boolean } {
  const check = isEntryMeterBugged(entry, baselines);
  if (!check.buggedHodometro && !check.buggedHorimetro) {
    return { sanitized: entry, changed: false };
  }

  const p = (entry.placa || '').trim().toUpperCase();
  const medHod = p ? baselines.medianHodByPlate.get(p) : undefined;
  let nextHod = Number(entry.hodometro) || 0;
  let nextHor = Number(entry.horimetro) || 0;

  if (check.buggedHodometro) {
    const split = tryDetectConcatenatedMeters(nextHod, medHod);
    if (split) {
      nextHod = split.hodometro;
      if (!nextHor || check.buggedHorimetro) {
        nextHor = split.horimetro;
      }
    } else {
      nextHod = 0;
    }
  }

  if (nextHor > MAX_VALID_HORIMETRO || (check.buggedHorimetro && nextHor === (Number(entry.horimetro) || 0))) {
    // Se hodômetro estava zerado e o valor no horímetro parece um hodômetro válido
    const originalHor = Number(entry.horimetro) || 0;
    if (nextHod === 0 && originalHor > MAX_VALID_HORIMETRO && originalHor <= MAX_VALID_HODOMETRO) {
      nextHod = originalHor;
    }
    nextHor = 0;
  }

  const { kmRodados: _km, kmPorLitro: _kml, litrosPorHora: _lph, ...restEntry } = entry;

  return {
    sanitized: {
      ...restEntry,
      hodometro: nextHod,
      horimetro: nextHor,
    },
    changed: true,
  };
}

/**
 * Recalcula ultimoHodometro e ultimoHorimetro seguros de um veículo a partir de lançamentos válidos.
 */
export function sanitizeVehicleMeters(vehicle: Vehicle, allEntries: FuelingEntry[]): Vehicle {
  const cleanPlate = (vehicle.placa || '').trim().toUpperCase();
  const baselines = buildPlateBaselineMap(allEntries);

  let maxValidHod =
    vehicle.ultimoHodometro && vehicle.ultimoHodometro <= MAX_VALID_HODOMETRO
      ? vehicle.ultimoHodometro
      : 0;
  let maxValidHor =
    vehicle.ultimoHorimetro && vehicle.ultimoHorimetro <= MAX_VALID_HORIMETRO
      ? vehicle.ultimoHorimetro
      : 0;

  // Se o veículo tinha valor > 1.500.000 ou > 100.000, recalcula do zero pelos lançamentos limpos
  const hadBuggedHod = (vehicle.ultimoHodometro || 0) > MAX_VALID_HODOMETRO;
  const hadBuggedHor = (vehicle.ultimoHorimetro || 0) > MAX_VALID_HORIMETRO;

  if (hadBuggedHod) maxValidHod = 0;
  if (hadBuggedHor) maxValidHor = 0;

  allEntries.forEach((e) => {
    const ep = (e.placa || '').trim().toUpperCase();
    const epc = (e.placaCarreta || '').trim().toUpperCase();
    const check = isEntryMeterBugged(e, baselines);

    if (ep === cleanPlate && !check.buggedHodometro && (e.hodometro || 0) > maxValidHod) {
      maxValidHod = e.hodometro;
    }
    if ((ep === cleanPlate || epc === cleanPlate) && !check.buggedHorimetro && (e.horimetro || 0) > maxValidHor) {
      maxValidHor = e.horimetro;
    }
  });

  return {
    ...vehicle,
    ultimoHodometro: maxValidHod,
    ultimoHorimetro: maxValidHor,
  };
}
