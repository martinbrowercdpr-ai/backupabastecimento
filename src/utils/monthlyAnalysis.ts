import * as XLSX from 'xlsx';
import { FuelingEntry, Vehicle } from '../types';
import { formatNumber } from './calculations';
import { getBrasiliaYearMonth } from './dateTime';
import {
  buildPlateBaselineMap,
  isEntryMeterBugged,
  MAX_VALID_HODOMETRO,
  MAX_VALID_HORIMETRO,
  MAX_SINGLE_TRIP_KM,
} from './meterValidation';

export interface VehicleMonthlySummary {
  mes: string; // Ex: "10/2026"
  mesKey: string; // Ex: "2026-10"
  placa: string;
  tipo: 'Cavalo' | 'Carreta';
  primeiroHodometro: number;
  ultimoHodometro: number;
  rodagemKm: number;
  primeiroHorimetro: number;
  ultimoHorimetro: number;
  horasTrabalhadas: number;
  totalLitros: number;
  quantidadeLancamentos: number;
  primeiraData: string;
  ultimaData: string;
  possivelQuedaHodometro: boolean;
  detalhesQueda?: string;
  horimetroZerado: boolean;
}

export interface OdometerDropAlert {
  placa: string;
  tipo: 'Cavalo' | 'Carreta';
  mes: string;
  dataAnterior: string;
  hodometroAnterior: number;
  dataAtual: string;
  hodometroAtual: number;
  quedaKm: number;
}

export interface MonthlyRankingDiagnostics {
  mes: string;
  mesKey: string;
  totalKmRodados: number;
  totalHorasTrabalhadas: number;
  totalLitrosDiesel: number;
  totalVeiculosComApontamento: number;
  totalCavalosAtivos: number;
  totalCarretasAtivas: number;
  mediaKmPorCavalo: number;
  mediaHorasPorCavalo: number;
  mediaHorasPorCarreta: number;
  top10MaiorRodagem: VehicleMonthlySummary[];
  top10MenorRodagem: VehicleMonthlySummary[];
  top10MaiorHorimetro: VehicleMonthlySummary[];
  top10MaisUtilizados: VehicleMonthlySummary[];
  veiculosSemApontamento: { placa: string; tipo: 'Cavalo' | 'Carreta' }[];
  veiculosComHorimetroZerado: VehicleMonthlySummary[];
  veiculosComQuedaHodometro: OdometerDropAlert[];
}

export interface CoupledLaunchItem {
  date: string;
  hora: string;
  cavalo: string;
  hodometro: number;
  motorista?: string;
  rota?: string;
  papel: 'inicial' | 'final' | 'intermediario' | 'ignorado' | 'sem_hodometro';
  motivo?: string;
}

export interface CoupledStretchDetail {
  cavalo: string;
  hodometroInicial: number;
  hodometroFinal: number;
  kmRodados: number;
  primeiraData: string;
  ultimaData: string;
  lancamentos: number;
  registros?: CoupledLaunchItem[];
}

export interface CarretaKmsRow {
  placa: string;
  tipo: 'Carreta' | 'Cavalo';
  kmPorMes: Record<string, number>;
  detalhesPorMes?: Record<string, CoupledStretchDetail[]>;
  totalKm: number;
  mesesComRodagem: number;
  mediaMensalKm: number;
}

export interface CarretaKmsMatrix {
  months: { mesKey: string; mesLabel: string }[];
  rows: CarretaKmsRow[];
}

/**
 * Normaliza placa removendo traços e espaços
 */
export function normalizePlate(placa: string): string {
  if (!placa) return '';
  return placa.trim().toUpperCase();
}

/**
 * Converte data YYYY-MM-DD em chave "YYYY-MM" e formato amigável "MM/YYYY"
 */
export function getMonthInfoFromDate(dateStr?: string): { mesKey: string; mesLabel: string } {
  if (!dateStr || dateStr.length < 7) {
    const mesKey = getBrasiliaYearMonth();
    const [y, m] = mesKey.split('-');
    return { mesKey, mesLabel: `${m}/${y}` };
  }
  const parts = dateStr.split('-');
  const y = parts[0];
  const m = parts[1] || '01';
  return { mesKey: `${y}-${m}`, mesLabel: `${m}/${y}` };
}

/**
 * Extrai todos os meses distintos presentes nos lançamentos
 */
export function getDistinctMonths(entries: FuelingEntry[]): { mesKey: string; mesLabel: string }[] {
  const map = new Map<string, string>();
  entries.forEach((e) => {
    if (e.date) {
      const { mesKey, mesLabel } = getMonthInfoFromDate(e.date);
      map.set(mesKey, mesLabel);
    }
  });

  const sortedKeys = Array.from(map.keys()).sort((a, b) => b.localeCompare(a));
  return sortedKeys.map((key) => ({
    mesKey: key,
    mesLabel: map.get(key) || key,
  }));
}

interface RawVehicleRecord {
  date: string;
  hora: string;
  hodometro: number;
  horimetro: number;
  litros: number;
}

interface OdometerPoint {
  date: string;
  hora: string;
  hodometro: number;
  rawHodometro?: number;
  cavalo?: string;
  motorista?: string;
  rota?: string;
  bugged?: boolean;
}

/**
 * Filtra sequência cronológica de hodômetros removendo valores > 1.500.000,
 * outliers isolados muito distantes da mediana mensal, quedas de digitação e saltos irreais (> 25.000 km),
 * escolhendo a maior cadeia crescente consistente.
 */
function extractCleanOdometerSequence<T extends OdometerPoint>(records: T[]): T[] {
  const validRange = records.filter(
    (r) => r.hodometro > 0 && r.hodometro <= MAX_VALID_HODOMETRO
  );
  if (validRange.length === 0) return [];

  let baselineFiltered = validRange;
  if (validRange.length >= 3) {
    const sortedVals = validRange.map((r) => r.hodometro).sort((a, b) => a - b);
    const mid = Math.floor(sortedVals.length / 2);
    const med =
      sortedVals.length % 2 === 0
        ? (sortedVals[mid - 1] + sortedVals[mid]) / 2
        : sortedVals[mid];
    const withinMedian = validRange.filter((r) => Math.abs(r.hodometro - med) <= 50_000);
    if (withinMedian.length > 0) {
      baselineFiltered = withinMedian;
    }
  }

  const n = baselineFiltered.length;
  if (n <= 1) return baselineFiltered;

  // Maior subsequência não-decrescente onde cada passo <= MAX_SINGLE_TRIP_KM
  // Evita que um pico isolado ou uma queda digitada errada contamine o inicial/final.
  const dpLen = new Array<number>(n).fill(1);
  const dpPrev = new Array<number>(n).fill(-1);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      const diff = baselineFiltered[i].hodometro - baselineFiltered[j].hodometro;
      if (diff >= 0 && diff <= MAX_SINGLE_TRIP_KM) {
        if (dpLen[j] + 1 >= dpLen[i]) {
          dpLen[i] = dpLen[j] + 1;
          dpPrev[i] = j;
        }
      }
    }
  }

  let bestEnd = 0;
  for (let i = 1; i < n; i++) {
    if (dpLen[i] >= dpLen[bestEnd]) {
      bestEnd = i;
    }
  }

  const clean: T[] = [];
  let cur = bestEnd;
  while (cur !== -1) {
    clean.push(baselineFiltered[cur]);
    cur = dpPrev[cur];
  }
  clean.reverse();
  return clean;
}

/**
 * Calcula quanto cada carreta rodou acoplada a cada cavalo dentro de um mês,
 * somando (Hodômetro Final - Hodômetro Inicial) de cada período de acoplamento.
 */
function computeCoupledCarretaStretchesForMonth(
  entriesInMonth: FuelingEntry[],
  vehicleTypeMap: Map<string, 'cavalo' | 'carreta'>,
  baselines: { medianHodByPlate: Map<string, number>; medianHorByPlate: Map<string, number> }
): Map<string, CoupledStretchDetail[]> {
  const sorted = [...entriesInMonth].sort((a, b) => {
    const dtA = `${a.date || ''}T${a.hora || '00:00'}`;
    const dtB = `${b.date || ''}T${b.hora || '00:00'}`;
    if (dtA !== dtB) return dtA.localeCompare(dtB);
    return (Number(a.hodometro) || 0) - (Number(b.hodometro) || 0);
  });

  const result = new Map<string, CoupledStretchDetail[]>();
  const activeStretchByCavalo = new Map<
    string,
    {
      carreta: string;
      cavalo: string;
      records: OdometerPoint[];
      totalEntries: number;
      primeiraData: string;
      ultimaData: string;
    }
  >();
  const directCarretaRecords = new Map<
    string,
    {
      records: OdometerPoint[];
      totalEntries: number;
      primeiraData: string;
      ultimaData: string;
    }
  >();

  const finalizeStretch = (st: {
    carreta: string;
    cavalo: string;
    records: OdometerPoint[];
    totalEntries: number;
    primeiraData: string;
    ultimaData: string;
  }) => {
    const isUnknownCavalo = st.cavalo === '__SEM_CAVALO__';
    const clean = isUnknownCavalo ? [] : extractCleanOdometerSequence(st.records);
    const cleanSet = new Set(clean);

    const hodInicial = clean.length > 0 ? clean[0].hodometro : 0;
    const hodFinal = clean.length > 0 ? clean[clean.length - 1].hodometro : 0;
    const kmRodados = hodFinal > hodInicial ? Math.max(0, hodFinal - hodInicial) : 0;

    const firstClean = clean[0];
    const lastClean = clean[clean.length - 1];

    const registros: CoupledLaunchItem[] = st.records.map((rec) => {
      if (isUnknownCavalo) {
        return {
          date: rec.date,
          hora: rec.hora,
          cavalo: 'Não informado',
          hodometro: rec.rawHodometro || rec.hodometro,
          motorista: rec.motorista,
          rota: rec.rota,
          papel: 'ignorado',
          motivo: 'Cavalo não informado (não é possível subtrair hodômetros sem identificar o cavalo)',
        };
      }
      if (rec.bugged || (rec.rawHodometro || 0) > MAX_VALID_HODOMETRO) {
        return {
          date: rec.date,
          hora: rec.hora,
          cavalo: rec.cavalo || st.cavalo,
          hodometro: rec.rawHodometro || 0,
          motorista: rec.motorista,
          rota: rec.rota,
          papel: 'ignorado',
          motivo: 'Hodômetro bugado / fora do padrão',
        };
      }
      if (!rec.hodometro || rec.hodometro <= 0) {
        return {
          date: rec.date,
          hora: rec.hora,
          cavalo: rec.cavalo || st.cavalo,
          hodometro: 0,
          motorista: rec.motorista,
          rota: rec.rota,
          papel: 'sem_hodometro',
          motivo: 'Sem hodômetro informado',
        };
      }
      if (!cleanSet.has(rec)) {
        return {
          date: rec.date,
          hora: rec.hora,
          cavalo: rec.cavalo || st.cavalo,
          hodometro: rec.hodometro,
          motorista: rec.motorista,
          rota: rec.rota,
          papel: 'ignorado',
          motivo: 'Descartado (queda ou salto fora da sequência)',
        };
      }
      let papel: CoupledLaunchItem['papel'] = 'intermediario';
      if (rec === firstClean && rec === lastClean) {
        papel = 'inicial';
      } else if (rec === firstClean) {
        papel = 'inicial';
      } else if (rec === lastClean) {
        papel = 'final';
      }
      return {
        date: rec.date,
        hora: rec.hora,
        cavalo: rec.cavalo || st.cavalo,
        hodometro: rec.hodometro,
        motorista: rec.motorista,
        rota: rec.rota,
        papel,
      };
    });

    if (!result.has(st.carreta)) {
      result.set(st.carreta, []);
    }
    result.get(st.carreta)!.push({
      cavalo: isUnknownCavalo ? 'Não informado' : st.cavalo,
      hodometroInicial: hodInicial,
      hodometroFinal: hodFinal,
      kmRodados,
      primeiraData: st.primeiraData,
      ultimaData: st.ultimaData,
      lancamentos: st.totalEntries,
      registros,
    });
  };

  sorted.forEach((entry) => {
    const date = entry.date || '';
    const hora = entry.hora || '00:00';
    const placaPrincipal = normalizePlate(entry.placa);
    const placaCarreta = normalizePlate(entry.placaCarreta || '');
    const isPrincipalCarreta = placaPrincipal
      ? vehicleTypeMap.get(placaPrincipal) === 'carreta'
      : false;

    const meterCheck = isEntryMeterBugged(entry, baselines);
    const rawHod = Number(entry.hodometro) || 0;
    const hod =
      !meterCheck.buggedHodometro && rawHod > 0 && rawHod <= MAX_VALID_HODOMETRO ? rawHod : 0;

    const point: OdometerPoint = {
      date,
      hora,
      hodometro: hod,
      rawHodometro: rawHod,
      cavalo: placaPrincipal || 'Não informado',
      motorista: entry.motorista || '',
      rota: entry.rota || '',
      bugged: meterCheck.buggedHodometro,
    };

    if (placaCarreta) {
      const cavaloKey =
        placaPrincipal && !isPrincipalCarreta ? placaPrincipal : '__SEM_CAVALO__';
      const active = activeStretchByCavalo.get(cavaloKey);

      if (active && active.carreta === placaCarreta) {
        active.totalEntries += 1;
        if (date) active.ultimaData = date;
        active.records.push(point);
      } else {
        if (active) {
          finalizeStretch(active);
        }
        activeStretchByCavalo.set(cavaloKey, {
          carreta: placaCarreta,
          cavalo: cavaloKey,
          records: [point],
          totalEntries: 1,
          primeiraData: date,
          ultimaData: date,
        });
      }
    } else if (isPrincipalCarreta && placaPrincipal) {
      if (!directCarretaRecords.has(placaPrincipal)) {
        directCarretaRecords.set(placaPrincipal, {
          records: [],
          totalEntries: 0,
          primeiraData: date,
          ultimaData: date,
        });
      }
      const dir = directCarretaRecords.get(placaPrincipal)!;
      dir.totalEntries += 1;
      if (date) dir.ultimaData = date;
      dir.records.push(point);
    }
  });

  activeStretchByCavalo.forEach((st) => finalizeStretch(st));
  directCarretaRecords.forEach((dir, carreta) => {
    finalizeStretch({
      carreta,
      cavalo: 'Direto na Carreta',
      records: dir.records,
      totalEntries: dir.totalEntries,
      primeiraData: dir.primeiraData,
      ultimaData: dir.ultimaData,
    });
  });

  return result;
}

/**
 * Consolida lançamentos agrupando por mês, placa e tipo (Cavalo / Carreta)
 */
export function calculateMonthlyAnalysis(
  allEntries: FuelingEntry[],
  vehicles: Vehicle[],
  selectedMesKey?: string
): {
  summaries: VehicleMonthlySummary[];
  cavalos: VehicleMonthlySummary[];
  carretas: VehicleMonthlySummary[];
  diagnostics: MonthlyRankingDiagnostics;
  availableMonths: { mesKey: string; mesLabel: string }[];
} {
  const availableMonths = getDistinctMonths(allEntries);
  const activeMesKey = selectedMesKey || availableMonths[0]?.mesKey || getMonthInfoFromDate().mesKey;
  const activeMesLabel = availableMonths.find((m) => m.mesKey === activeMesKey)?.mesLabel || activeMesKey.split('-').reverse().join('/');

  // Filtra lançamentos do mês selecionado (se selectedMesKey === 'TODOS', considera todos)
  const filteredEntries = selectedMesKey === 'TODOS'
    ? allEntries
    : allEntries.filter((e) => getMonthInfoFromDate(e.date).mesKey === activeMesKey);

  // Mapa de tipo conhecido a partir do cadastro da frota
  const vehicleTypeMap = new Map<string, 'cavalo' | 'carreta'>();
  vehicles.forEach((v) => {
    vehicleTypeMap.set(normalizePlate(v.placa), v.tipo || 'cavalo');
  });

  // Agrupamento: chave = `${mesKey}__${tipo}__${placa}`
  const groups = new Map<string, {
    mes: string;
    mesKey: string;
    placa: string;
    tipo: 'Cavalo' | 'Carreta';
    records: RawVehicleRecord[];
  }>();

  const getOrCreateGroup = (mesKey: string, mesLabel: string, placa: string, tipo: 'Cavalo' | 'Carreta') => {
    const key = `${mesKey}__${tipo}__${placa}`;
    if (!groups.has(key)) {
      groups.set(key, {
        mes: mesLabel,
        mesKey,
        placa,
        tipo,
        records: [],
      });
    }
    return groups.get(key)!;
  };

  const baselines = buildPlateBaselineMap(allEntries);

  // Pré-calcula trechos acoplados por mês para atribuir rodagem (Hod. Final - Hod. Inicial) às Carretas
  const entriesByMonth = new Map<string, FuelingEntry[]>();
  filteredEntries.forEach((entry) => {
    const { mesKey } = getMonthInfoFromDate(entry.date);
    if (!entriesByMonth.has(mesKey)) entriesByMonth.set(mesKey, []);
    entriesByMonth.get(mesKey)!.push(entry);
  });

  const coupledByMonthAndCarreta = new Map<string, Map<string, CoupledStretchDetail[]>>();
  entriesByMonth.forEach((list, mKey) => {
    coupledByMonthAndCarreta.set(
      mKey,
      computeCoupledCarretaStretchesForMonth(list, vehicleTypeMap, baselines)
    );
  });

  filteredEntries.forEach((entry) => {
    const { mesKey, mesLabel } = getMonthInfoFromDate(entry.date);
    const date = entry.date || '';
    const hora = entry.hora || '00:00';
    const meterCheck = isEntryMeterBugged(entry, baselines);
    const entryHodometro = meterCheck.buggedHodometro ? 0 : (Number(entry.hodometro) || 0);
    const entryHorimetro = meterCheck.buggedHorimetro ? 0 : (Number(entry.horimetro) || 0);

    // 1. Processa CAVALO (se houver placa principal)
    if (entry.placa) {
      const placaCavalo = normalizePlate(entry.placa);
      const isRegisteredCarreta = vehicleTypeMap.get(placaCavalo) === 'carreta';
      const tipo: 'Cavalo' | 'Carreta' = isRegisteredCarreta ? 'Carreta' : 'Cavalo';

      // Litros do cavalo: se especificado litrosCavalo, usa ele; senão usa litrosDiesel (descontando litrosCarreta)
      const litrosCav = entry.litrosCavalo !== undefined
        ? Number(entry.litrosCavalo) || 0
        : (entry.litrosCarreta ? 0 : Number(entry.litrosDiesel) || 0);

      const group = getOrCreateGroup(mesKey, mesLabel, placaCavalo, tipo);
      group.records.push({
        date,
        hora,
        hodometro: entryHodometro,
        // Se for cavalo, usa horímetro apenas se não houver placaCarreta ou se for registrado como carreta
        horimetro: isRegisteredCarreta ? entryHorimetro : (entry.placaCarreta ? 0 : entryHorimetro),
        litros: litrosCav,
      });
    }

    // 2. Processa CARRETA TK (se houver placaCarreta informada)
    if (entry.placaCarreta) {
      const placaCarreta = normalizePlate(entry.placaCarreta);
      const litrosCarreta = Number(entry.litrosCarreta) || 0;

      const groupCarreta = getOrCreateGroup(mesKey, mesLabel, placaCarreta, 'Carreta');
      groupCarreta.records.push({
        date,
        hora,
        hodometro: 0,
        horimetro: entryHorimetro,
        litros: litrosCarreta,
      });
    }
  });

  const summaries: VehicleMonthlySummary[] = [];
  const odometerDropAlerts: OdometerDropAlert[] = [];

  groups.forEach((group) => {
    // Ordena registros cronologicamente por data e depois por hora
    group.records.sort((a, b) => {
      const dtA = `${a.date}T${a.hora}`;
      const dtB = `${b.date}T${b.hora}`;
      return dtA.localeCompare(dtB);
    });

    const records = group.records;
    if (records.length === 0) return;

    const primeiraData = records[0].date;
    const ultimaData = records[records.length - 1].date;

    // 1. Primeiro e Último Hodômetro (somente valores válidos <= 1.500.000, sem outliers nem saltos irreais)
    const validHodometros = extractCleanOdometerSequence(records);
    let primeiroHodometro = validHodometros.length > 0 ? validHodometros[0].hodometro : 0;
    let ultimoHodometro = validHodometros.length > 0 ? validHodometros[validHodometros.length - 1].hodometro : 0;
    let rodagemKm = Math.max(0, ultimoHodometro - primeiroHodometro);

    // Se for Carreta, soma (Hodômetro Final - Hodômetro Inicial) de cada trecho em que esteve acoplada no mês
    if (group.tipo === 'Carreta') {
      const monthStretches = coupledByMonthAndCarreta.get(group.mesKey)?.get(group.placa) || [];
      if (monthStretches.length > 0) {
        const coupledSum = monthStretches.reduce((acc, st) => acc + st.kmRodados, 0);
        rodagemKm = coupledSum;
        const stretchesWithHod = monthStretches.filter((st) => st.hodometroInicial > 0);
        if (stretchesWithHod.length === 1) {
          primeiroHodometro = stretchesWithHod[0].hodometroInicial;
          ultimoHodometro = stretchesWithHod[0].hodometroFinal;
        }
      }
    }

    // 2. Primeiro e Último Horímetro (somente valores válidos <= 100.000 h)
    const validHorimetros = records.filter(
      (r) => r.horimetro > 0 && r.horimetro <= MAX_VALID_HORIMETRO
    );
    const primeiroHorimetro = validHorimetros.length > 0 ? validHorimetros[0].horimetro : 0;
    const ultimoHorimetro = validHorimetros.length > 0 ? validHorimetros[validHorimetros.length - 1].horimetro : 0;
    let horasTrabalhadas = Math.max(0, ultimoHorimetro - primeiroHorimetro);

    const totalLitros = records.reduce((acc, r) => acc + r.litros, 0);

    // 3. Verificação de Queda de Hodômetro (Possível erro de lançamento)
    let possivelQuedaHodometro = false;
    let detalhesQueda = '';
    const rawValidHodometros = records.filter(
      (r) => r.hodometro > 0 && r.hodometro <= MAX_VALID_HODOMETRO
    );

    for (let i = 1; i < rawValidHodometros.length; i++) {
      const ant = rawValidHodometros[i - 1];
      const atu = rawValidHodometros[i];
      if (atu.hodometro < ant.hodometro) {
        possivelQuedaHodometro = true;
        const diff = ant.hodometro - atu.hodometro;
        detalhesQueda = `Queda de ${formatNumber(ant.hodometro, 0)} km (${ant.date}) para ${formatNumber(atu.hodometro, 0)} km (${atu.date}) [-${formatNumber(diff, 0)} km]`;

        odometerDropAlerts.push({
          placa: group.placa,
          tipo: group.tipo,
          mes: group.mes,
          dataAnterior: ant.date,
          hodometroAnterior: ant.hodometro,
          dataAtual: atu.date,
          hodometroAtual: atu.hodometro,
          quedaKm: diff,
        });
      }
    }

    const horimetroZerado = ultimoHorimetro === 0 && primeiroHorimetro === 0;

    summaries.push({
      mes: group.mes,
      mesKey: group.mesKey,
      placa: group.placa,
      tipo: group.tipo,
      primeiroHodometro,
      ultimoHodometro,
      rodagemKm,
      primeiroHorimetro,
      ultimoHorimetro,
      horasTrabalhadas,
      totalLitros: Number(totalLitros.toFixed(2)),
      quantidadeLancamentos: records.length,
      primeiraData,
      ultimaData,
      possivelQuedaHodometro,
      detalhesQueda,
      horimetroZerado,
    });
  });

  // Ordena por tipo (Cavalo primeiro) e depois por Placa
  summaries.sort((a, b) => {
    if (a.tipo !== b.tipo) {
      return a.tipo === 'Cavalo' ? -1 : 1;
    }
    return a.placa.localeCompare(b.placa);
  });

  const cavalos = summaries.filter((s) => s.tipo === 'Cavalo');
  const carretas = summaries.filter((s) => s.tipo === 'Carreta');

  // Identificar veículos cadastrados na frota SEM apontamento no mês
  const activePlatesSet = new Set(summaries.map((s) => normalizePlate(s.placa)));
  const veiculosSemApontamento: { placa: string; tipo: 'Cavalo' | 'Carreta' }[] = [];

  vehicles.forEach((v) => {
    const cleanPlaca = normalizePlate(v.placa);
    if (!activePlatesSet.has(cleanPlaca)) {
      veiculosSemApontamento.push({
        placa: cleanPlaca,
        tipo: v.tipo === 'carreta' ? 'Carreta' : 'Cavalo',
      });
    }
  });

  veiculosSemApontamento.sort((a, b) => a.placa.localeCompare(b.placa));

  // Totais e Médias
  const totalKmRodados = cavalos.reduce((acc, c) => acc + c.rodagemKm, 0);
  const totalHorasTrabalhadas = summaries.reduce((acc, s) => acc + s.horasTrabalhadas, 0);
  const totalLitrosDiesel = summaries.reduce((acc, s) => acc + s.totalLitros, 0);
  const totalCavalosAtivos = cavalos.length;
  const totalCarretasAtivas = carretas.length;

  const mediaKmPorCavalo = totalCavalosAtivos > 0 ? Number((totalKmRodados / totalCavalosAtivos).toFixed(1)) : 0;
  const horasCavalos = cavalos.reduce((acc, c) => acc + c.horasTrabalhadas, 0);
  const mediaHorasPorCavalo = totalCavalosAtivos > 0 ? Number((horasCavalos / totalCavalosAtivos).toFixed(1)) : 0;
  const horasCarretas = carretas.reduce((acc, c) => acc + c.horasTrabalhadas, 0);
  const mediaHorasPorCarreta = totalCarretasAtivas > 0 ? Number((horasCarretas / totalCarretasAtivas).toFixed(1)) : 0;

  // Rankings
  const top10MaiorRodagem = [...cavalos]
    .filter((c) => c.rodagemKm > 0)
    .sort((a, b) => b.rodagemKm - a.rodagemKm)
    .slice(0, 10);

  const top10MenorRodagem = [...cavalos]
    .filter((c) => c.rodagemKm > 0)
    .sort((a, b) => a.rodagemKm - b.rodagemKm)
    .slice(0, 10);

  const top10MaiorHorimetro = [...summaries]
    .filter((s) => s.horasTrabalhadas > 0)
    .sort((a, b) => b.horasTrabalhadas - a.horasTrabalhadas)
    .slice(0, 10);

  const top10MaisUtilizados = [...summaries]
    .sort((a, b) => b.quantidadeLancamentos - a.quantidadeLancamentos || b.rodagemKm - a.rodagemKm)
    .slice(0, 10);

  const veiculosComHorimetroZerado = summaries.filter((s) => s.horimetroZerado);

  const diagnostics: MonthlyRankingDiagnostics = {
    mes: activeMesLabel,
    mesKey: activeMesKey,
    totalKmRodados,
    totalHorasTrabalhadas,
    totalLitrosDiesel: Number(totalLitrosDiesel.toFixed(2)),
    totalVeiculosComApontamento: summaries.length,
    totalCavalosAtivos,
    totalCarretasAtivas,
    mediaKmPorCavalo,
    mediaHorasPorCavalo,
    mediaHorasPorCarreta,
    top10MaiorRodagem,
    top10MenorRodagem,
    top10MaiorHorimetro,
    top10MaisUtilizados,
    veiculosSemApontamento,
    veiculosComHorimetroZerado,
    veiculosComQuedaHodometro: odometerDropAlerts,
  };

  return {
    summaries,
    cavalos,
    carretas,
    diagnostics,
    availableMonths,
  };
}

/**
 * Calcula a matriz "Carreta KMs":
 * 1. Para cada placa e mês, soma quanto rodou usando (Hodômetro Final - Hodômetro Inicial):
 *    - Para Carretas: soma (Hodômetro Final - Hodômetro Inicial) de cada trecho em que esteve acoplada ao cavalo no mês.
 *    - Para Cavalos: calcula (Último Hodômetro - Primeiro Hodômetro) do cavalo no mês.
 * 2. Calcula a média mensal dividindo o total de KM pela quantidade de meses em que houve rodagem (> 0).
 */
export function calculateCarretaKmsMatrix(
  allEntries: FuelingEntry[],
  vehicles: Vehicle[]
): CarretaKmsMatrix {
  const vehicleTypeMap = new Map<string, 'cavalo' | 'carreta'>();
  vehicles.forEach((v) => {
    vehicleTypeMap.set(normalizePlate(v.placa), v.tipo || 'cavalo');
  });

  const monthsMap = new Map<string, string>();
  const entriesByMonth = new Map<string, FuelingEntry[]>();

  allEntries.forEach((entry) => {
    if (!entry.date) return;
    const { mesKey, mesLabel } = getMonthInfoFromDate(entry.date);
    monthsMap.set(mesKey, mesLabel);
    if (!entriesByMonth.has(mesKey)) {
      entriesByMonth.set(mesKey, []);
    }
    entriesByMonth.get(mesKey)!.push(entry);
  });

  const plateMap = new Map<
    string,
    {
      placa: string;
      tipo: 'Carreta' | 'Cavalo';
      kmPorMes: Record<string, number>;
      detalhesPorMes: Record<string, CoupledStretchDetail[]>;
    }
  >();

  const ensurePlate = (placa: string, tipo: 'Carreta' | 'Cavalo') => {
    const key = `${tipo}__${placa}`;
    if (!plateMap.has(key)) {
      plateMap.set(key, {
        placa,
        tipo,
        kmPorMes: {},
        detalhesPorMes: {},
      });
    }
    return plateMap.get(key)!;
  };

  const baselines = buildPlateBaselineMap(allEntries);

  entriesByMonth.forEach((monthEntries, mesKey) => {
    const sortedMonth = [...monthEntries].sort((a, b) => {
      const dtA = `${a.date || ''}T${a.hora || '00:00'}`;
      const dtB = `${b.date || ''}T${b.hora || '00:00'}`;
      if (dtA !== dtB) return dtA.localeCompare(dtB);
      return (Number(a.hodometro) || 0) - (Number(b.hodometro) || 0);
    });

    // 1. CAVALOS: Hodômetro Inicial e Hodômetro Final do mês para cada Cavalo
    const cavaloRecords = new Map<string, OdometerPoint[]>();
    const cavaloEntryCount = new Map<string, number>();

    sortedMonth.forEach((entry) => {
      const placaPrincipal = normalizePlate(entry.placa);
      if (!placaPrincipal) return;
      if (vehicleTypeMap.get(placaPrincipal) === 'carreta') return;

      cavaloEntryCount.set(placaPrincipal, (cavaloEntryCount.get(placaPrincipal) || 0) + 1);
      const meterCheck = isEntryMeterBugged(entry, baselines);
      const rawHod = Number(entry.hodometro) || 0;
      const hod =
        !meterCheck.buggedHodometro && rawHod > 0 && rawHod <= MAX_VALID_HODOMETRO ? rawHod : 0;

      if (!cavaloRecords.has(placaPrincipal)) {
        cavaloRecords.set(placaPrincipal, []);
      }
      if (hod > 0) {
        cavaloRecords.get(placaPrincipal)!.push({
          date: entry.date || '',
          hora: entry.hora || '00:00',
          hodometro: hod,
        });
      }
    });

    cavaloRecords.forEach((pts, placaCavalo) => {
      const cObj = ensurePlate(placaCavalo, 'Cavalo');
      const clean = extractCleanOdometerSequence(pts);
      const hodInicial = clean.length > 0 ? clean[0].hodometro : 0;
      const hodFinal = clean.length > 0 ? clean[clean.length - 1].hodometro : 0;
      const km = hodFinal > hodInicial ? Math.max(0, hodFinal - hodInicial) : 0;

      cObj.kmPorMes[mesKey] = (cObj.kmPorMes[mesKey] || 0) + km;
      if (hodInicial > 0 || km > 0) {
        cObj.detalhesPorMes[mesKey] = [
          {
            cavalo: placaCavalo,
            hodometroInicial: hodInicial,
            hodometroFinal: hodFinal,
            kmRodados: km,
            primeiraData: clean[0]?.date || '',
            ultimaData: clean[clean.length - 1]?.date || '',
            lancamentos: cavaloEntryCount.get(placaCavalo) || pts.length,
          },
        ];
      }
    });

    // 2. CARRETAS: Soma de (Hodômetro Final - Hodômetro Inicial) enquanto acoplada ao Cavalo
    const carretaStretches = computeCoupledCarretaStretchesForMonth(
      sortedMonth,
      vehicleTypeMap,
      baselines
    );

    carretaStretches.forEach((stretches, placaCarreta) => {
      const carObj = ensurePlate(placaCarreta, 'Carreta');
      const somaKmAcoplado = stretches.reduce((acc, st) => acc + st.kmRodados, 0);
      carObj.kmPorMes[mesKey] = (carObj.kmPorMes[mesKey] || 0) + somaKmAcoplado;
      carObj.detalhesPorMes[mesKey] = stretches;
    });
  });

  // Meses ordenados cronologicamente do mais antigo ao mais recente
  const months = Array.from(monthsMap.keys())
    .sort((a, b) => a.localeCompare(b))
    .map((mesKey) => ({
      mesKey,
      mesLabel: monthsMap.get(mesKey) || mesKey,
    }));

  const rows: CarretaKmsRow[] = Array.from(plateMap.values()).map((item) => {
    const filledKmPorMes: Record<string, number> = {};
    let totalKm = 0;
    let mesesComRodagem = 0;

    months.forEach((m) => {
      const val = Math.round(item.kmPorMes[m.mesKey] || 0);
      filledKmPorMes[m.mesKey] = val;
      totalKm += val;
      if (val > 0) {
        mesesComRodagem += 1;
      }
    });

    const mediaMensalKm =
      mesesComRodagem > 0 ? Number((totalKm / mesesComRodagem).toFixed(1)) : 0;

    return {
      placa: item.placa,
      tipo: item.tipo,
      kmPorMes: filledKmPorMes,
      detalhesPorMes: item.detalhesPorMes,
      totalKm,
      mesesComRodagem,
      mediaMensalKm,
    };
  });

  rows.sort((a, b) => {
    if (b.totalKm !== a.totalKm) return b.totalKm - a.totalKm;
    return a.placa.localeCompare(b.placa);
  });

  return { months, rows };
}

/**
 * Exporta o arquivo Excel completo com as ABAS solicitadas:
 * ABA 1 - Resumo Geral
 * ABA 2 - Cavalos
 * ABA 3 - Carretas
 * ABA 4 - Ranking e Diagnósticos
 * ABA 5 - Carreta KMs (Matriz Mensal por Placa + Média Mensal)
 */
export function exportMonthlyAnalysisToExcel(
  summaries: VehicleMonthlySummary[],
  cavalos: VehicleMonthlySummary[],
  carretas: VehicleMonthlySummary[],
  diagnostics: MonthlyRankingDiagnostics,
  carretaKms?: CarretaKmsMatrix
) {
  const wb = XLSX.utils.book_new();

  // -------------------------------------------------------------
  // ABA 1 - RESUMO GERAL
  // -------------------------------------------------------------
  const aba1Rows: (string | number)[][] = [
    ['RELATÓRIO MENSAL CONSOLIDADO DE RODAGEM E HORAS TRABALHADAS'],
    [`MÊS DE REFERÊNCIA: ${diagnostics.mes}`, '', '', '', '', '', '', '', ''],
    [''],
    [
      'MÊS',
      'TIPO',
      'PLACA',
      'PRIMEIRO HODÔMETRO',
      'ÚLTIMO HODÔMETRO',
      'RODAGEM (KM)',
      'PRIMEIRO HORÍMETRO',
      'ÚLTIMO HORÍMETRO',
      'HORAS TRABALHADAS',
      'TOTAL LITROS (L)',
      'QTD LANÇAMENTOS',
      'OBSERVAÇÕES / ALERTAS',
    ],
  ];

  summaries.forEach((s) => {
    aba1Rows.push([
      s.mes,
      s.tipo,
      s.placa,
      s.primeiroHodometro,
      s.ultimoHodometro,
      s.rodagemKm,
      s.primeiroHorimetro,
      s.ultimoHorimetro,
      s.horasTrabalhadas,
      s.totalLitros,
      s.quantidadeLancamentos,
      s.possivelQuedaHodometro ? `ATENÇÃO: ${s.detalhesQueda}` : 'OK',
    ]);
  });

  // Linha de totalizadores
  aba1Rows.push([
    'TOTAIS',
    `${diagnostics.totalVeiculosComApontamento} Veículos`,
    '',
    '',
    '',
    diagnostics.totalKmRodados,
    '',
    '',
    diagnostics.totalHorasTrabalhadas,
    diagnostics.totalLitrosDiesel,
    summaries.reduce((acc, s) => acc + s.quantidadeLancamentos, 0),
    '',
  ]);

  const ws1 = XLSX.utils.aoa_to_sheet(aba1Rows);
  ws1['!cols'] = [
    { wch: 10 }, // Mês
    { wch: 12 }, // Tipo
    { wch: 14 }, // Placa
    { wch: 20 }, // Primeiro Hod
    { wch: 20 }, // Último Hod
    { wch: 16 }, // Rodagem Km
    { wch: 20 }, // Primeiro Hor
    { wch: 20 }, // Último Hor
    { wch: 18 }, // Horas
    { wch: 16 }, // Total Litros
    { wch: 16 }, // Qtd
    { wch: 35 }, // Observações
  ];
  XLSX.utils.book_append_sheet(wb, ws1, 'Resumo Geral');

  // -------------------------------------------------------------
  // ABA 2 - CAVALOS (Apenas Cavalos)
  // -------------------------------------------------------------
  const aba2Rows: (string | number)[][] = [
    ['CONSOLIDAÇÃO MENSAL - CAVALOS (RODAGEM KM E CONSUMO)'],
    [`MÊS: ${diagnostics.mes}`, `TOTAL CAVALOS ATIVOS: ${diagnostics.totalCavalosAtivos}`, `TOTAL KM RODADOS: ${formatNumber(diagnostics.totalKmRodados, 0)} KM`, `MÉDIA KM/CAVALO: ${formatNumber(diagnostics.mediaKmPorCavalo, 1)} KM`],
    [''],
    [
      'MÊS',
      'PLACA CAVALO',
      'PRIMEIRO HODÔMETRO',
      'ÚLTIMO HODÔMETRO',
      'RODAGEM (KM)',
      'PRIMEIRA DATA',
      'ÚLTIMA DATA',
      'LITROS ABASTECIDOS (L)',
      'MÉDIA KM/L',
      'QTD LANÇAMENTOS',
      'STATUS HODÔMETRO',
    ],
  ];

  cavalos.forEach((c) => {
    const kmPorLitro = c.totalLitros > 0 && c.rodagemKm > 0 ? Number((c.rodagemKm / c.totalLitros).toFixed(2)) : 0;
    aba2Rows.push([
      c.mes,
      c.placa,
      c.primeiroHodometro,
      c.ultimoHodometro,
      c.rodagemKm,
      c.primeiraData,
      c.ultimaData,
      c.totalLitros,
      kmPorLitro > 0 ? kmPorLitro : '-',
      c.quantidadeLancamentos,
      c.possivelQuedaHodometro ? `ATENÇÃO: ${c.detalhesQueda}` : 'OK',
    ]);
  });

  aba2Rows.push([
    'TOTAL CAVALOS',
    `${cavalos.length} Cavalos`,
    '',
    '',
    diagnostics.totalKmRodados,
    '',
    '',
    cavalos.reduce((acc, c) => acc + c.totalLitros, 0),
    '',
    cavalos.reduce((acc, c) => acc + c.quantidadeLancamentos, 0),
    '',
  ]);

  const ws2 = XLSX.utils.aoa_to_sheet(aba2Rows);
  ws2['!cols'] = [
    { wch: 10 },
    { wch: 16 },
    { wch: 20 },
    { wch: 20 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 22 },
    { wch: 14 },
    { wch: 16 },
    { wch: 35 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, 'Cavalos');

  // -------------------------------------------------------------
  // ABA 3 - CARRETAS (Apenas Carretas Thermo King)
  // -------------------------------------------------------------
  const aba3Rows: (string | number)[][] = [
    ['CONSOLIDAÇÃO MENSAL - CARRETAS THERMO KING (HORAS TRABALHADAS E DIESEL TK)'],
    [`MÊS: ${diagnostics.mes}`, `TOTAL CARRETAS ATIVAS: ${diagnostics.totalCarretasAtivas}`, `TOTAL HORAS TK: ${formatNumber(diagnostics.totalHorasTrabalhadas, 1)} h`, `MÉDIA HORAS/CARRETA: ${formatNumber(diagnostics.mediaHorasPorCarreta, 1)} h`],
    [''],
    [
      'MÊS',
      'PLACA CARRETA TK',
      'PRIMEIRO HORÍMETRO',
      'ÚLTIMO HORÍMETRO',
      'HORAS TRABALHADAS (h)',
      'PRIMEIRA DATA',
      'ÚLTIMA DATA',
      'LITROS DIESEL TK (L)',
      'CONSUMO (L/h)',
      'QTD ABASTECIMENTOS',
      'OBSERVAÇÕES',
    ],
  ];

  carretas.forEach((car) => {
    const litrosPorHora = car.horasTrabalhadas > 0 && car.totalLitros > 0 ? Number((car.totalLitros / car.horasTrabalhadas).toFixed(2)) : 0;
    aba3Rows.push([
      car.mes,
      car.placa,
      car.primeiroHorimetro,
      car.ultimoHorimetro,
      car.horasTrabalhadas,
      car.primeiraData,
      car.ultimaData,
      car.totalLitros,
      litrosPorHora > 0 ? litrosPorHora : '-',
      car.quantidadeLancamentos,
      car.horimetroZerado ? 'Horímetro zerado' : 'OK',
    ]);
  });

  aba3Rows.push([
    'TOTAL CARRETAS',
    `${carretas.length} Carretas`,
    '',
    '',
    carretas.reduce((acc, c) => acc + c.horasTrabalhadas, 0),
    '',
    '',
    carretas.reduce((acc, c) => acc + c.totalLitros, 0),
    '',
    carretas.reduce((acc, c) => acc + c.quantidadeLancamentos, 0),
    '',
  ]);

  const ws3 = XLSX.utils.aoa_to_sheet(aba3Rows);
  ws3['!cols'] = [
    { wch: 10 },
    { wch: 18 },
    { wch: 20 },
    { wch: 20 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 14 },
    { wch: 18 },
    { wch: 25 },
  ];
  XLSX.utils.book_append_sheet(wb, ws3, 'Carretas');

  // -------------------------------------------------------------
  // ABA 4 - RANKING & DIAGNÓSTICOS
  // -------------------------------------------------------------
  const aba4Rows: (string | number)[][] = [
    ['INDICADORES GERAIS, RANKINGS E AUDITORIA DA FROTA'],
    [`MÊS DE REFERÊNCIA: ${diagnostics.mes}`],
    [''],
    ['1. RESUMO GERAL DO MÊS'],
    ['INDICADOR', 'VALOR'],
    ['Total KM Rodados no Mês', `${formatNumber(diagnostics.totalKmRodados, 0)} KM`],
    ['Média KM Rodados por Cavalo', `${formatNumber(diagnostics.mediaKmPorCavalo, 1)} KM`],
    ['Total Horas Trabalhadas', `${formatNumber(diagnostics.totalHorasTrabalhadas, 1)} h`],
    ['Média Horas por Cavalo', `${formatNumber(diagnostics.mediaHorasPorCavalo, 1)} h`],
    ['Média Horas por Carreta TK', `${formatNumber(diagnostics.mediaHorasPorCarreta, 1)} h`],
    ['Total Litros Diesel Abastecidos', `${formatNumber(diagnostics.totalLitrosDiesel, 1)} L`],
    ['Cavalos Ativos com Apontamento', diagnostics.totalCavalosAtivos],
    ['Carretas Ativas com Apontamento', diagnostics.totalCarretasAtivas],
    ['Veículos sem Nenhum Apontamento no Mês', diagnostics.veiculosSemApontamento.length],
    ['Alertas de Queda de Hodômetro (Possíveis Erros)', diagnostics.veiculosComQuedaHodometro.length],
    [''],
    ['2. TOP 10 MAIOR RODAGEM (KM)'],
    ['POSIÇÃO', 'PLACA', 'TIPO', 'RODAGEM (KM)', 'PRIMEIRO HOD.', 'ÚLTIMO HOD.'],
  ];

  diagnostics.top10MaiorRodagem.forEach((v, idx) => {
    aba4Rows.push([idx + 1, v.placa, v.tipo, v.rodagemKm, v.primeiroHodometro, v.ultimoHodometro]);
  });

  aba4Rows.push(
    [''],
    ['3. TOP 10 MENOR RODAGEM (KM) - VEÍCULOS POUCO RODADOS'],
    ['POSIÇÃO', 'PLACA', 'TIPO', 'RODAGEM (KM)', 'PRIMEIRO HOD.', 'ÚLTIMO HOD.']
  );
  diagnostics.top10MenorRodagem.forEach((v, idx) => {
    aba4Rows.push([idx + 1, v.placa, v.tipo, v.rodagemKm, v.primeiroHodometro, v.ultimoHodometro]);
  });

  aba4Rows.push(
    [''],
    ['4. TOP 10 MAIOR UTILIZAÇÃO DE HORÍMETRO (HORAS TRABALHADAS)'],
    ['POSIÇÃO', 'PLACA', 'TIPO', 'HORAS TRABALHADAS (h)', 'PRIMEIRO HOR.', 'ÚLTIMO HOR.']
  );
  diagnostics.top10MaiorHorimetro.forEach((v, idx) => {
    aba4Rows.push([idx + 1, v.placa, v.tipo, v.horasTrabalhadas, v.primeiroHorimetro, v.ultimoHorimetro]);
  });

  aba4Rows.push(
    [''],
    ['5. TOP 10 VEÍCULOS MAIS UTILIZADOS (FREQUÊNCIA DE ABASTECIMENTOS)'],
    ['POSIÇÃO', 'PLACA', 'TIPO', 'QTD LANÇAMENTOS', 'RODAGEM KM', 'TOTAL LITROS']
  );
  diagnostics.top10MaisUtilizados.forEach((v, idx) => {
    aba4Rows.push([idx + 1, v.placa, v.tipo, v.quantidadeLancamentos, v.rodagemKm, v.totalLitros]);
  });

  aba4Rows.push(
    [''],
    ['6. AUDITORIA: VEÍCULOS COM QUEDA DE HODÔMETRO (POSSÍVEL ERRO DE LANÇAMENTO)'],
    ['PLACA', 'TIPO', 'DATA ANTERIOR', 'HODÔMETRO ANTERIOR', 'DATA ATUAL', 'HODÔMETRO ATUAL (MENOR)', 'DIFERENÇA (QUEDA KM)', 'AVALIAÇÃO']
  );
  if (diagnostics.veiculosComQuedaHodometro.length === 0) {
    aba4Rows.push(['Nenhuma queda de hodômetro detectada.', 'Nenhum erro de hodômetro encontrado nos lançamentos deste mês.', '', '', '', '', '', '']);
  } else {
    diagnostics.veiculosComQuedaHodometro.forEach((q) => {
      aba4Rows.push([
        q.placa,
        q.tipo,
        q.dataAnterior,
        q.hodometroAnterior,
        q.dataAtual,
        q.hodometroAtual,
        `-${q.quedaKm} KM`,
        'Possível erro de digitação de hodômetro no sistema',
      ]);
    });
  }

  aba4Rows.push(
    [''],
    ['7. VEÍCULOS CADASTRADOS NA FROTA SEM APONTAMENTO NO MÊS'],
    ['PLACA', 'TIPO CADASTRADO', 'SITUAÇÃO']
  );
  if (diagnostics.veiculosSemApontamento.length === 0) {
    aba4Rows.push(['Todos os veículos cadastrados na frota tiveram apontamento neste mês.', '', '']);
  } else {
    diagnostics.veiculosSemApontamento.forEach((v) => {
      aba4Rows.push([v.placa, v.tipo, 'Sem nenhum registro de abastecimento no mês selecionado']);
    });
  }

  aba4Rows.push(
    [''],
    ['8. VEÍCULOS COM HORÍMETRO ZERADO'],
    ['PLACA', 'TIPO', 'HORÍMETRO']
  );
  if (diagnostics.veiculosComHorimetroZerado.length === 0) {
    aba4Rows.push(['Nenhum veículo com horímetro zerado.', '', '']);
  } else {
    diagnostics.veiculosComHorimetroZerado.forEach((v) => {
      aba4Rows.push([v.placa, v.tipo, '0 horas (sem horímetro registrado)']);
    });
  }

  const ws4 = XLSX.utils.aoa_to_sheet(aba4Rows);
  ws4['!cols'] = [
    { wch: 10 },
    { wch: 20 },
    { wch: 18 },
    { wch: 22 },
    { wch: 22 },
    { wch: 24 },
    { wch: 22 },
    { wch: 45 },
  ];
  XLSX.utils.book_append_sheet(wb, ws4, 'Ranking e Diagnósticos');

  // -------------------------------------------------------------
  // ABA 5 - CARRETA KMS (Matriz Mensal de KM por Placa e Média)
  // -------------------------------------------------------------
  if (carretaKms && carretaKms.months.length > 0) {
    const headerRow: (string | number)[] = [
      'PLACA',
      'TIPO',
      ...carretaKms.months.map((m) => m.mesLabel),
      'TOTAL KM',
      'MESES C/ RODAGEM',
      'MÉDIA MENSAL (KM)',
    ];

    const aba5Rows: (string | number)[][] = [
      ['MATRIZ MENSAL - CARRETA KMS (RODAGEM ACOPLADA: HODÔMETRO FINAL - INICIAL)'],
      ['Fórmula: Soma por mês = ∑ (Hodômetro Final - Hodômetro Inicial) com a carreta acoplada ao cavalo; Média Mensal = Total KM ÷ Meses com Rodagem (> 0)'],
      [''],
      headerRow,
    ];

    carretaKms.rows.forEach((row) => {
      aba5Rows.push([
        row.placa,
        row.tipo,
        ...carretaKms.months.map((m) => row.kmPorMes[m.mesKey] || 0),
        row.totalKm,
        row.mesesComRodagem,
        row.mediaMensalKm,
      ]);
    });

    const totalPorMes = carretaKms.months.map((m) =>
      carretaKms.rows.reduce((acc, r) => acc + (r.kmPorMes[m.mesKey] || 0), 0)
    );
    const grandTotalKm = carretaKms.rows.reduce((acc, r) => acc + r.totalKm, 0);

    aba5Rows.push([
      'TOTAL GERAL',
      `${carretaKms.rows.length} Placas`,
      ...totalPorMes,
      grandTotalKm,
      '',
      '',
    ]);

    const ws5 = XLSX.utils.aoa_to_sheet(aba5Rows);
    ws5['!cols'] = [
      { wch: 16 },
      { wch: 12 },
      ...carretaKms.months.map(() => ({ wch: 14 })),
      { wch: 16 },
      { wch: 18 },
      { wch: 20 },
    ];
    XLSX.utils.book_append_sheet(wb, ws5, 'Carreta KMs');
  }

  // Grava e dispara o download do arquivo
  const filename = `Analise_Frota_Mensal_${diagnostics.mes.replace('/', '_')}.xlsx`;
  XLSX.writeFile(wb, filename);
}
