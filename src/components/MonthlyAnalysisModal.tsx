import React, { useState, useMemo } from 'react';
import {
  X,
  Download,
  Calendar,
  Search,
  Truck,
  Snowflake,
  TrendingUp,
  AlertTriangle,
  Award,
  Clock,
  Gauge,
  Fuel,
  CheckCircle2,
  HelpCircle,
  FileSpreadsheet,
  AlertCircle,
  ChevronRight,
  ChevronDown,
  BarChart3,
  ListFilter
} from 'lucide-react';
import { FuelingEntry, Vehicle } from '../types';
import {
  calculateMonthlyAnalysis,
  calculateCarretaKmsMatrix,
  exportMonthlyAnalysisToExcel,
  VehicleMonthlySummary
} from '../utils/monthlyAnalysis';
import { formatNumber } from '../utils/calculations';

interface MonthlyAnalysisModalProps {
  entries: FuelingEntry[];
  vehicles: Vehicle[];
  onClose: () => void;
}

export const MonthlyAnalysisModal: React.FC<MonthlyAnalysisModalProps> = ({
  entries,
  vehicles,
  onClose,
}) => {
  const [selectedMesKey, setSelectedMesKey] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'resumo' | 'cavalos' | 'carretas' | 'carreta_kms' | 'ranking'>('resumo');
  const [searchPlaca, setSearchPlaca] = useState<string>('');
  const [carretaKmsTipoFilter, setCarretaKmsTipoFilter] = useState<'todas' | 'Carreta' | 'Cavalo'>('todas');
  const [expandedCarretaKmsKey, setExpandedCarretaKmsKey] = useState<string | null>(null);

  // Executa cálculos consolidados
  const analysis = useMemo(() => {
    return calculateMonthlyAnalysis(entries, vehicles, selectedMesKey || undefined);
  }, [entries, vehicles, selectedMesKey]);

  // Matriz mensal Carreta KMs (todos os meses e média mensal por placa)
  const carretaKmsMatrix = useMemo(() => {
    return calculateCarretaKmsMatrix(entries, vehicles);
  }, [entries, vehicles]);

  // Se ainda não escolheu mês e há meses disponíveis, seleciona o mais recente
  const currentMesKey = selectedMesKey || analysis.diagnostics.mesKey;

  // Filtra por busca de placa
  const filterList = (list: VehicleMonthlySummary[]) => {
    if (!searchPlaca.trim()) return list;
    const clean = searchPlaca.trim().toUpperCase();
    return list.filter((item) => item.placa.toUpperCase().includes(clean));
  };

  const filteredSummaries = filterList(analysis.summaries);
  const filteredCavalos = filterList(analysis.cavalos);
  const filteredCarretas = filterList(analysis.carretas);

  const filteredCarretaKmsRows = useMemo(() => {
    const cleanSearch = searchPlaca.trim().toUpperCase();
    return carretaKmsMatrix.rows.filter((row) => {
      if (carretaKmsTipoFilter !== 'todas' && row.tipo !== carretaKmsTipoFilter) {
        return false;
      }
      if (cleanSearch && !row.placa.toUpperCase().includes(cleanSearch)) {
        return false;
      }
      return true;
    });
  }, [carretaKmsMatrix.rows, carretaKmsTipoFilter, searchPlaca]);

  const handleExportExcel = () => {
    exportMonthlyAnalysisToExcel(
      analysis.summaries,
      analysis.cavalos,
      analysis.carretas,
      analysis.diagnostics,
      carretaKmsMatrix
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-7xl max-h-[94vh] bg-slate-900 rounded-2xl shadow-2xl border border-slate-700 overflow-hidden flex flex-col my-auto animate-in fade-in zoom-in-95 duration-150 text-white">
        
        {/* ==================== HEADER DO MODAL ==================== */}
        <div className="p-4 sm:p-5 bg-slate-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-violet-600 to-indigo-600 text-white rounded-xl shadow-lg shadow-violet-600/30 shrink-0">
              <BarChart3 className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-black text-base sm:text-lg uppercase text-white tracking-wide">
                  Análise Mensal de Rodagem & Horas
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                  {analysis.diagnostics.mes}
                </span>
                {analysis.diagnostics.veiculosComQuedaHodometro.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1 animate-pulse">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                    <span>{analysis.diagnostics.veiculosComQuedaHodometro.length} Alerta(s) de Hodômetro</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Cálculo de rodagem (Último - Primeiro Hodômetro), horas trabalhadas, separação Cavalo / Carreta e auditoria
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-end sm:self-auto shrink-0">
            {/* Botão Exportar Excel com 5 Abas */}
            <button
              onClick={handleExportExcel}
              className="px-3.5 sm:px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer whitespace-nowrap active:scale-95"
              title="Exportar pasta de trabalho Excel (.xlsx) com as 5 Abas (Resumo, Cavalos, Carretas, Carreta KMs, Ranking)"
            >
              <Download className="w-4 h-4 stroke-[2.5]" />
              <span>Exportar Excel (5 Abas)</span>
            </button>

            {/* Fechar */}
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              title="Fechar Janela"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ==================== BARRA DE CONTROLE & FILTROS ==================== */}
        <div className="p-3 sm:p-4 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          
          {/* Seletor de Mês e Busca */}
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            {/* Seletor de Mês */}
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-amber-300 shadow-sm shrink-0">
              <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
              <label htmlFor="select-mes-analise" className="text-slate-400 text-[11px] font-sans font-normal uppercase">Mês:</label>
              <select
                id="select-mes-analise"
                value={currentMesKey}
                onChange={(e) => setSelectedMesKey(e.target.value)}
                className="bg-transparent text-amber-300 font-bold focus:outline-none cursor-pointer pr-1 text-xs"
              >
                {analysis.availableMonths.map((m) => (
                  <option key={m.mesKey} value={m.mesKey} className="bg-slate-900 text-white">
                    {m.mesLabel}
                  </option>
                ))}
                {analysis.availableMonths.length > 1 && (
                  <option value="TODOS" className="bg-slate-900 text-amber-300 font-bold">
                    Todos os Meses (Consolidado Geral)
                  </option>
                )}
              </select>
            </div>

            {/* Campo de Busca por Placa */}
            <div className="relative flex-1 sm:w-60 min-w-[180px]">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar placa..."
                value={searchPlaca}
                onChange={(e) => setSearchPlaca(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs font-mono text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500 uppercase"
              />
              {searchPlaca && (
                <button
                  onClick={() => setSearchPlaca('')}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Abas correspondentes às 4 ABAS do Excel */}
          <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 overflow-x-auto w-full md:w-auto">
            <button
              onClick={() => setActiveTab('resumo')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'resumo'
                  ? 'bg-violet-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Aba 1: Resumo Geral</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-950/60 font-mono">
                {analysis.summaries.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('cavalos')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'cavalos'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Aba 2: Cavalos</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-950/60 font-mono">
                {analysis.cavalos.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('carretas')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'carretas'
                  ? 'bg-cyan-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>Aba 3: Carretas TK</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-950/60 font-mono">
                {analysis.carretas.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('carreta_kms')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'carreta_kms'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>Carreta KMs</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-950/60 font-mono">
                {carretaKmsMatrix.rows.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('ranking')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'ranking'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>Aba 4: Ranking & Diagnósticos</span>
              {analysis.diagnostics.veiculosComQuedaHodometro.length > 0 && (
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              )}
            </button>
          </div>

        </div>

        {/* ==================== KPI CARDS RESUMO DO MÊS ==================== */}
        <div className="p-3 sm:p-4 bg-slate-900/60 border-b border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 shrink-0">
          
          {/* Total Km Rodados */}
          <div className="p-2.5 sm:p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs font-bold uppercase text-slate-400 flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-blue-400" /> Total Rodagem
            </span>
            <div className="mt-1">
              <span className="text-base sm:text-lg md:text-xl font-black font-mono text-blue-400">
                {formatNumber(analysis.diagnostics.totalKmRodados, 0)}
              </span>
              <span className="text-[10px] font-bold text-slate-400 ml-1">KM</span>
            </div>
          </div>

          {/* Média Km por Cavalo */}
          <div className="p-2.5 sm:p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs font-bold uppercase text-slate-400 flex items-center gap-1">
              <Truck className="w-3.5 h-3.5 text-indigo-400" /> Média / Cavalo
            </span>
            <div className="mt-1">
              <span className="text-base sm:text-lg md:text-xl font-black font-mono text-indigo-300">
                {formatNumber(analysis.diagnostics.mediaKmPorCavalo, 1)}
              </span>
              <span className="text-[10px] font-bold text-slate-400 ml-1">KM</span>
            </div>
          </div>

          {/* Total Horas Trabalhadas */}
          <div className="p-2.5 sm:p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs font-bold uppercase text-slate-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-cyan-400" /> Horas Trabalhadas
            </span>
            <div className="mt-1">
              <span className="text-base sm:text-lg md:text-xl font-black font-mono text-cyan-400">
                {formatNumber(analysis.diagnostics.totalHorasTrabalhadas, 1)}
              </span>
              <span className="text-[10px] font-bold text-slate-400 ml-1">h</span>
            </div>
          </div>

          {/* Média Horas por Carreta */}
          <div className="p-2.5 sm:p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs font-bold uppercase text-slate-400 flex items-center gap-1">
              <Snowflake className="w-3.5 h-3.5 text-cyan-300" /> Média / Carreta
            </span>
            <div className="mt-1">
              <span className="text-base sm:text-lg md:text-xl font-black font-mono text-cyan-300">
                {formatNumber(analysis.diagnostics.mediaHorasPorCarreta, 1)}
              </span>
              <span className="text-[10px] font-bold text-slate-400 ml-1">h</span>
            </div>
          </div>

          {/* Total Litros Diesel */}
          <div className="p-2.5 sm:p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs font-bold uppercase text-slate-400 flex items-center gap-1">
              <Fuel className="w-3.5 h-3.5 text-amber-400" /> Total Diesel
            </span>
            <div className="mt-1">
              <span className="text-base sm:text-lg md:text-xl font-black font-mono text-amber-400">
                {formatNumber(analysis.diagnostics.totalLitrosDiesel, 1)}
              </span>
              <span className="text-[10px] font-bold text-slate-400 ml-1">L</span>
            </div>
          </div>

          {/* Frota Ativa / Sem Apontamento */}
          <div className="p-2.5 sm:p-3 bg-slate-950 rounded-xl border border-slate-800 flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs font-bold uppercase text-slate-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Veículos Ativos
            </span>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-base sm:text-lg md:text-xl font-black font-mono text-emerald-400">
                {analysis.diagnostics.totalVeiculosComApontamento}
              </span>
              <span className="text-[10px] font-bold text-slate-400">
                / {vehicles.length} frota
              </span>
            </div>
          </div>

        </div>

        {/* ==================== CONTEÚDO PRINCIPAL (TABELAS / AUDITORIA) ==================== */}
        <div className="p-4 sm:p-6 overflow-y-auto max-h-[calc(94vh-240px)] space-y-6">
          
          {/* -------------------- ABA 1: RESUMO GERAL -------------------- */}
          {activeTab === 'resumo' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-extrabold text-sm uppercase text-slate-100 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-violet-400" />
                    Aba 1: Resumo Geral Consolidado ({filteredSummaries.length} veículos)
                  </h4>
                  <p className="text-xs text-slate-400">
                    Primeiro e último hodômetro/horímetro do mês com cálculo automático de rodagem e horas trabalhadas
                  </p>
                </div>
                <div className="text-xs font-mono text-slate-400 bg-slate-950 px-3 py-1 rounded-lg border border-slate-800 self-start sm:self-auto">
                  Fórmula: Rodagem = Último Hod. - Primeiro Hod.
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-800 rounded-xl shadow-lg bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-300 font-extrabold uppercase text-[11px] border-b border-slate-800">
                      <th className="p-3">MÊS</th>
                      <th className="p-3">TIPO</th>
                      <th className="p-3">PLACA</th>
                      <th className="p-3 text-right">PRIMEIRO HOD.</th>
                      <th className="p-3 text-right">ÚLTIMO HOD.</th>
                      <th className="p-3 text-right bg-blue-500/10 text-blue-300">RODAGEM (KM)</th>
                      <th className="p-3 text-right">PRIMEIRO HOR.</th>
                      <th className="p-3 text-right">ÚLTIMO HOR.</th>
                      <th className="p-3 text-right bg-cyan-500/10 text-cyan-300">HORAS (h)</th>
                      <th className="p-3 text-right">DIESEL (L)</th>
                      <th className="p-3 text-center">LANÇ.</th>
                      <th className="p-3 text-center">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono text-[11px]">
                    {filteredSummaries.map((s, idx) => (
                      <tr
                        key={`${s.mesKey}-${s.tipo}-${s.placa}-${idx}`}
                        className={`hover:bg-slate-800/50 transition-colors ${
                          s.possivelQuedaHodometro ? 'bg-rose-950/20' : ''
                        }`}
                      >
                        <td className="p-3 text-slate-400 whitespace-nowrap">{s.mes}</td>
                        <td className="p-3 font-sans">
                          {s.tipo === 'Cavalo' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                              <Truck className="w-3 h-3 text-blue-400" /> Cavalo
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                              <Snowflake className="w-3 h-3 text-cyan-400" /> Carreta
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-bold text-white whitespace-nowrap">{s.placa}</td>
                        <td className="p-3 text-right text-slate-300">
                          {s.primeiroHodometro > 0 ? formatNumber(s.primeiroHodometro, 0) : '-'}
                        </td>
                        <td className="p-3 text-right text-slate-300">
                          {s.ultimoHodometro > 0 ? formatNumber(s.ultimoHodometro, 0) : '-'}
                        </td>
                        <td className="p-3 text-right font-black text-blue-400 bg-blue-500/10 whitespace-nowrap">
                          {s.rodagemKm > 0 ? `${formatNumber(s.rodagemKm, 0)} km` : '-'}
                        </td>
                        <td className="p-3 text-right text-slate-300">
                          {s.primeiroHorimetro > 0 ? formatNumber(s.primeiroHorimetro, 0) : '-'}
                        </td>
                        <td className="p-3 text-right text-slate-300">
                          {s.ultimoHorimetro > 0 ? formatNumber(s.ultimoHorimetro, 0) : '-'}
                        </td>
                        <td className="p-3 text-right font-black text-cyan-400 bg-cyan-500/10 whitespace-nowrap">
                          {s.horasTrabalhadas > 0 ? `${formatNumber(s.horasTrabalhadas, 1)} h` : '-'}
                        </td>
                        <td className="p-3 text-right text-amber-300 font-bold whitespace-nowrap">
                          {s.totalLitros > 0 ? `${formatNumber(s.totalLitros, 1)} L` : '-'}
                        </td>
                        <td className="p-3 text-center text-slate-300">{s.quantidadeLancamentos}</td>
                        <td className="p-3 text-center font-sans">
                          {s.possivelQuedaHodometro ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40 cursor-help"
                              title={s.detalhesQueda}
                            >
                              <AlertTriangle className="w-3 h-3 text-rose-400" />
                              <span>Queda Hodômetro</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold">
                              <CheckCircle2 className="w-3 h-3" /> OK
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredSummaries.length === 0 && (
                      <tr>
                        <td colSpan={12} className="p-8 text-center text-slate-500 font-sans text-xs">
                          Nenhum lançamento encontrado para os filtros selecionados.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* -------------------- ABA 2: CAVALOS -------------------- */}
          {activeTab === 'cavalos' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-extrabold text-sm uppercase text-slate-100 flex items-center gap-2">
                    <Truck className="w-4 h-4 text-blue-400" />
                    Aba 2: Cavalos ({filteredCavalos.length} veículos)
                  </h4>
                  <p className="text-xs text-slate-400">
                    Apenas caminhões e tratores (Cavalo) com controle de odômetro, rodagem e média Km/L
                  </p>
                </div>
                <div className="text-xs font-mono text-blue-300 bg-blue-950/40 border border-blue-500/30 px-3 py-1 rounded-lg">
                  Total Km Cavalos: {formatNumber(analysis.diagnostics.totalKmRodados, 0)} KM
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-800 rounded-xl shadow-lg bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-300 font-extrabold uppercase text-[11px] border-b border-slate-800">
                      <th className="p-3">MÊS</th>
                      <th className="p-3">PLACA CAVALO</th>
                      <th className="p-3 text-right">PRIMEIRO HOD.</th>
                      <th className="p-3 text-right">ÚLTIMO HOD.</th>
                      <th className="p-3 text-right bg-blue-500/10 text-blue-300">RODAGEM (KM)</th>
                      <th className="p-3">PRIMEIRA DATA</th>
                      <th className="p-3">ÚLTIMA DATA</th>
                      <th className="p-3 text-right">LITROS (L)</th>
                      <th className="p-3 text-right">MÉDIA KM/L</th>
                      <th className="p-3 text-center">LANÇ.</th>
                      <th className="p-3 text-center">AUDITORIA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono text-[11px]">
                    {filteredCavalos.map((c, idx) => {
                      const kmPorLitro = c.totalLitros > 0 && c.rodagemKm > 0 ? Number((c.rodagemKm / c.totalLitros).toFixed(2)) : 0;
                      return (
                        <tr
                          key={`cav-${c.placa}-${idx}`}
                          className={`hover:bg-slate-800/50 transition-colors ${
                            c.possivelQuedaHodometro ? 'bg-rose-950/20' : ''
                          }`}
                        >
                          <td className="p-3 text-slate-400">{c.mes}</td>
                          <td className="p-3 font-bold text-white flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                            <span>{c.placa}</span>
                          </td>
                          <td className="p-3 text-right text-slate-300">
                            {c.primeiroHodometro > 0 ? formatNumber(c.primeiroHodometro, 0) : '-'}
                          </td>
                          <td className="p-3 text-right text-slate-300">
                            {c.ultimoHodometro > 0 ? formatNumber(c.ultimoHodometro, 0) : '-'}
                          </td>
                          <td className="p-3 text-right font-black text-blue-400 bg-blue-500/10">
                            {c.rodagemKm > 0 ? `${formatNumber(c.rodagemKm, 0)} km` : '-'}
                          </td>
                          <td className="p-3 text-slate-400">{c.primeiraData.split('-').reverse().join('/')}</td>
                          <td className="p-3 text-slate-400">{c.ultimaData.split('-').reverse().join('/')}</td>
                          <td className="p-3 text-right text-amber-300 font-bold">
                            {c.totalLitros > 0 ? `${formatNumber(c.totalLitros, 1)} L` : '-'}
                          </td>
                          <td className="p-3 text-right text-emerald-400 font-bold">
                            {kmPorLitro > 0 ? `${kmPorLitro} km/L` : '-'}
                          </td>
                          <td className="p-3 text-center text-slate-300">{c.quantidadeLancamentos}</td>
                          <td className="p-3 text-center font-sans">
                            {c.possivelQuedaHodometro ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40 cursor-help"
                                title={c.detalhesQueda}
                              >
                                <AlertTriangle className="w-3 h-3 text-rose-400" />
                                <span>Ver Alerta</span>
                              </span>
                            ) : (
                              <span className="text-emerald-400 font-bold text-[10px]">Normal</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredCavalos.length === 0 && (
                      <tr>
                        <td colSpan={11} className="p-8 text-center text-slate-500 font-sans text-xs">
                          Nenhum cavalo encontrado para os filtros selecionados.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* -------------------- ABA 3: CARRETAS -------------------- */}
          {activeTab === 'carretas' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-extrabold text-sm uppercase text-slate-100 flex items-center gap-2">
                    <Snowflake className="w-4 h-4 text-cyan-400" />
                    Aba 3: Carretas Thermo King ({filteredCarretas.length} veículos)
                  </h4>
                  <p className="text-xs text-slate-400">
                    Apenas carretas refrigeradas (TK) com controle de horímetro, horas trabalhadas e consumo horário (L/h)
                  </p>
                </div>
                <div className="text-xs font-mono text-cyan-300 bg-cyan-950/40 border border-cyan-500/30 px-3 py-1 rounded-lg">
                  Total Horas Carretas: {formatNumber(analysis.diagnostics.totalHorasTrabalhadas, 1)} h
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-800 rounded-xl shadow-lg bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-300 font-extrabold uppercase text-[11px] border-b border-slate-800">
                      <th className="p-3">MÊS</th>
                      <th className="p-3">PLACA CARRETA TK</th>
                      <th className="p-3 text-right">PRIMEIRO HORÍMETRO</th>
                      <th className="p-3 text-right">ÚLTIMO HORÍMETRO</th>
                      <th className="p-3 text-right bg-cyan-500/10 text-cyan-300">HORAS TRABALHADAS</th>
                      <th className="p-3">PRIMEIRA DATA</th>
                      <th className="p-3">ÚLTIMA DATA</th>
                      <th className="p-3 text-right">LITROS TK (L)</th>
                      <th className="p-3 text-right">CONSUMO (L/h)</th>
                      <th className="p-3 text-center">LANÇ.</th>
                      <th className="p-3 text-center">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono text-[11px]">
                    {filteredCarretas.map((car, idx) => {
                      const litrosPorHora = car.horasTrabalhadas > 0 && car.totalLitros > 0 ? Number((car.totalLitros / car.horasTrabalhadas).toFixed(2)) : 0;
                      return (
                        <tr
                          key={`car-${car.placa}-${idx}`}
                          className="hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="p-3 text-slate-400">{car.mes}</td>
                          <td className="p-3 font-bold text-white flex items-center gap-1.5">
                            <Snowflake className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            <span>{car.placa}</span>
                          </td>
                          <td className="p-3 text-right text-slate-300">
                            {car.primeiroHorimetro > 0 ? `${formatNumber(car.primeiroHorimetro, 0)} h` : '-'}
                          </td>
                          <td className="p-3 text-right text-slate-300">
                            {car.ultimoHorimetro > 0 ? `${formatNumber(car.ultimoHorimetro, 0)} h` : '-'}
                          </td>
                          <td className="p-3 text-right font-black text-cyan-400 bg-cyan-500/10">
                            {car.horasTrabalhadas > 0 ? `${formatNumber(car.horasTrabalhadas, 1)} h` : '-'}
                          </td>
                          <td className="p-3 text-slate-400">{car.primeiraData.split('-').reverse().join('/')}</td>
                          <td className="p-3 text-slate-400">{car.ultimaData.split('-').reverse().join('/')}</td>
                          <td className="p-3 text-right text-amber-300 font-bold">
                            {car.totalLitros > 0 ? `${formatNumber(car.totalLitros, 1)} L` : '-'}
                          </td>
                          <td className="p-3 text-right text-cyan-300 font-bold">
                            {litrosPorHora > 0 ? `${litrosPorHora} L/h` : '-'}
                          </td>
                          <td className="p-3 text-center text-slate-300">{car.quantidadeLancamentos}</td>
                          <td className="p-3 text-center font-sans">
                            {car.horimetroZerado ? (
                              <span className="text-slate-400 text-[10px]">Horímetro zerado</span>
                            ) : (
                              <span className="text-emerald-400 font-bold text-[10px]">Ativa</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredCarretas.length === 0 && (
                      <tr>
                        <td colSpan={11} className="p-8 text-center text-slate-500 font-sans text-xs">
                          Nenhuma carreta TK encontrada para os filtros selecionados.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* -------------------- ABA: CARRETA KMS (MATRIZ MENSAL) -------------------- */}
          {activeTab === 'carreta_kms' && (
            <div className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h4 className="font-extrabold text-sm uppercase text-slate-100 flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-emerald-400" />
                    Carreta KMs — Soma Mensal por Placa & Média Mensal ({filteredCarretaKmsRows.length} placas)
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Soma por mês usando <span className="text-emerald-300 font-semibold">Hodômetro Final − Hodômetro Inicial</span> enquanto a carreta esteve acoplada ao cavalo (clique em uma placa para ver o detalhamento).
                  </p>
                </div>

                {/* Filtro por Tipo de Placa */}
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 self-start">
                  <button
                    type="button"
                    onClick={() => setCarretaKmsTipoFilter('todas')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      carretaKmsTipoFilter === 'todas'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Todas ({carretaKmsMatrix.rows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCarretaKmsTipoFilter('Carreta')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                      carretaKmsTipoFilter === 'Carreta'
                        ? 'bg-cyan-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Snowflake className="w-3 h-3" />
                    Carretas TK ({carretaKmsMatrix.rows.filter((r) => r.tipo === 'Carreta').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCarretaKmsTipoFilter('Cavalo')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                      carretaKmsTipoFilter === 'Cavalo'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Truck className="w-3 h-3" />
                    Cavalos ({carretaKmsMatrix.rows.filter((r) => r.tipo === 'Cavalo').length})
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-800 rounded-xl shadow-lg bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-300 font-extrabold uppercase text-[11px] border-b border-slate-800">
                      <th className="p-3 sticky left-0 bg-slate-950 z-10 border-r border-slate-800">PLACA</th>
                      <th className="p-3 border-r border-slate-800">TIPO</th>
                      {carretaKmsMatrix.months.map((m) => (
                        <th key={`col-mes-${m.mesKey}`} className="p-3 text-right whitespace-nowrap border-r border-slate-800/60">
                          {m.mesLabel}
                        </th>
                      ))}
                      <th className="p-3 text-right bg-blue-500/10 text-blue-300 whitespace-nowrap border-r border-slate-800">
                        TOTAL KM
                      </th>
                      <th className="p-3 text-center whitespace-nowrap border-r border-slate-800">
                        MESES C/ KM
                      </th>
                      <th className="p-3 text-right bg-emerald-500/15 text-emerald-300 whitespace-nowrap">
                        MÉDIA MENSAL (KM)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono text-[11px]">
                    {filteredCarretaKmsRows.map((row) => {
                      const rowKey = `ckms-${row.tipo}-${row.placa}`;
                      const isExpanded = expandedCarretaKmsKey === rowKey;
                      const monthEntriesWithDetails = carretaKmsMatrix.months
                        .map((m) => ({
                          mesLabel: m.mesLabel,
                          mesKey: m.mesKey,
                          stretches: row.detalhesPorMes?.[m.mesKey] || [],
                        }))
                        .filter((item) => item.stretches.length > 0);

                      return (
                        <React.Fragment key={rowKey}>
                          <tr
                            onClick={() => setExpandedCarretaKmsKey(isExpanded ? null : rowKey)}
                            className="hover:bg-slate-800/50 transition-colors cursor-pointer"
                            title="Clique para ver Hodômetro Inicial e Final por mês/acoplamento"
                          >
                            <td className="p-3 font-bold text-white whitespace-nowrap sticky left-0 bg-slate-950 border-r border-slate-800">
                              <span className="inline-flex items-center gap-1.5">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                )}
                                <span>{row.placa}</span>
                              </span>
                            </td>
                            <td className="p-3 font-sans border-r border-slate-800 whitespace-nowrap">
                              {row.tipo === 'Carreta' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                                  <Snowflake className="w-3 h-3 text-cyan-400" /> Carreta
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                  <Truck className="w-3 h-3 text-blue-400" /> Cavalo
                                </span>
                              )}
                            </td>
                            {carretaKmsMatrix.months.map((m) => {
                              const km = row.kmPorMes[m.mesKey] || 0;
                              return (
                                <td
                                  key={`cell-${row.placa}-${m.mesKey}`}
                                  className={`p-3 text-right whitespace-nowrap border-r border-slate-800/40 ${
                                    km > 0 ? 'text-slate-100 font-bold' : 'text-slate-600'
                                  }`}
                                >
                                  {km > 0 ? `${formatNumber(km, 0)} km` : '0'}
                                </td>
                              );
                            })}
                            <td className="p-3 text-right font-black text-blue-400 bg-blue-500/10 whitespace-nowrap border-r border-slate-800">
                              {formatNumber(row.totalKm, 0)} km
                            </td>
                            <td className="p-3 text-center text-slate-300 whitespace-nowrap border-r border-slate-800">
                              {row.mesesComRodagem}
                            </td>
                            <td className="p-3 text-right font-black text-emerald-400 bg-emerald-500/10 whitespace-nowrap">
                              {formatNumber(row.mediaMensalKm, 1)} km
                            </td>
                          </tr>

                          {isExpanded && monthEntriesWithDetails.length > 0 && (
                            <tr className="bg-slate-900/90">
                              <td colSpan={carretaKmsMatrix.months.length + 5} className="p-3 border-b border-slate-800">
                                <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2">
                                  <div className="text-[11px] font-sans font-bold text-emerald-300 uppercase tracking-wide flex items-center justify-between">
                                    <span>
                                      Memória de Cálculo ({row.tipo} {row.placa}) — Hodômetro Inicial vs Final Acoplado
                                    </span>
                                    <span className="text-slate-400 font-normal normal-case">
                                      Soma de (Hodômetro Final − Hodômetro Inicial) por período acoplado
                                    </span>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-[11px] font-mono">
                                      <thead>
                                        <tr className="text-slate-400 border-b border-slate-800 text-left">
                                          <th className="py-1.5 px-2">MÊS</th>
                                          <th className="py-1.5 px-2">CAVALO ACOPLADO</th>
                                          <th className="py-1.5 px-2">PERÍODO</th>
                                          <th className="py-1.5 px-2 text-right">HODÔMETRO INICIAL</th>
                                          <th className="py-1.5 px-2 text-right">HODÔMETRO FINAL</th>
                                          <th className="py-1.5 px-2 text-right text-emerald-300">KM RODADO</th>
                                          <th className="py-1.5 px-2 text-center">LANÇ.</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-800/60">
                                        {monthEntriesWithDetails.flatMap((mItem) =>
                                          mItem.stretches.map((st, sIdx) => (
                                            <React.Fragment key={`${rowKey}-${mItem.mesKey}-${sIdx}`}>
                                              <tr className="text-slate-200 bg-slate-900/40">
                                                <td className="py-1.5 px-2 text-amber-300 font-bold">{mItem.mesLabel}</td>
                                                <td className="py-1.5 px-2 font-bold">{st.cavalo}</td>
                                                <td className="py-1.5 px-2 text-slate-400">
                                                  {st.primeiraData ? st.primeiraData.split('-').reverse().join('/') : '-'}
                                                  {st.ultimaData && st.ultimaData !== st.primeiraData
                                                    ? ` até ${st.ultimaData.split('-').reverse().join('/')}`
                                                    : ''}
                                                </td>
                                                <td className="py-1.5 px-2 text-right">
                                                  {st.hodometroInicial > 0 ? `${formatNumber(st.hodometroInicial, 0)} km` : '-'}
                                                </td>
                                                <td className="py-1.5 px-2 text-right">
                                                  {st.hodometroFinal > 0 ? `${formatNumber(st.hodometroFinal, 0)} km` : '-'}
                                                </td>
                                                <td className="py-1.5 px-2 text-right font-black text-emerald-400">
                                                  {formatNumber(st.kmRodados, 0)} km
                                                </td>
                                                <td className="py-1.5 px-2 text-center text-slate-400">{st.lancamentos}</td>
                                              </tr>
                                              {st.registros && st.registros.length > 0 && (
                                                <tr>
                                                  <td colSpan={7} className="pb-2 pt-1 px-3 bg-slate-950/70">
                                                    <div className="border-l-2 border-emerald-500/40 pl-3 space-y-1">
                                                      <div className="text-[10px] font-sans font-bold text-slate-400 uppercase tracking-wider">
                                                        Lançamentos deste trecho ({st.registros.length}):
                                                      </div>
                                                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5">
                                                        {st.registros.map((reg, rIdx) => {
                                                          const badgeClass =
                                                            reg.papel === 'inicial'
                                                              ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                                                              : reg.papel === 'final'
                                                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                                              : reg.papel === 'ignorado'
                                                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                                                              : reg.papel === 'sem_hodometro'
                                                              ? 'bg-slate-800 text-slate-400 border-slate-700'
                                                              : 'bg-slate-800/80 text-slate-300 border-slate-700/80';
                                                          const badgeLabel =
                                                            reg.papel === 'inicial'
                                                              ? 'INICIAL'
                                                              : reg.papel === 'final'
                                                              ? 'FINAL'
                                                              : reg.papel === 'ignorado'
                                                              ? 'IGNORADO'
                                                              : reg.papel === 'sem_hodometro'
                                                              ? 'S/ HOD.'
                                                              : 'INTERM.';

                                                          return (
                                                            <div
                                                              key={`${rowKey}-${mItem.mesKey}-${sIdx}-reg-${rIdx}`}
                                                              className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-900/90 border border-slate-800/80 text-[10px]"
                                                              title={reg.motivo || `${reg.motorista || ''} ${reg.rota ? `• ${reg.rota}` : ''}`}
                                                            >
                                                              <div className="flex items-center gap-1.5 min-w-0">
                                                                <span className={`px-1.5 py-0.5 rounded border font-sans font-bold text-[9px] shrink-0 ${badgeClass}`}>
                                                                  {badgeLabel}
                                                                </span>
                                                                <span className="text-slate-300 shrink-0">
                                                                  {reg.date ? reg.date.split('-').reverse().join('/') : '-'} {reg.hora}
                                                                </span>
                                                                {reg.rota && (
                                                                  <span className="text-slate-500 truncate font-sans">
                                                                    {reg.rota}
                                                                  </span>
                                                                )}
                                                              </div>
                                                              <span className={`font-bold shrink-0 ${reg.papel === 'ignorado' ? 'line-through text-rose-400' : 'text-slate-100'}`}>
                                                                {reg.hodometro > 0 ? `${formatNumber(reg.hodometro, 0)} km` : '-'}
                                                              </span>
                                                            </div>
                                                          );
                                                        })}
                                                      </div>
                                                    </div>
                                                  </td>
                                                </tr>
                                              )}
                                            </React.Fragment>
                                          ))
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                    {filteredCarretaKmsRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={carretaKmsMatrix.months.length + 5}
                          className="p-8 text-center text-slate-500 font-sans text-xs"
                        >
                          Nenhum registro encontrado para os filtros selecionados.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {filteredCarretaKmsRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-900 border-t-2 border-slate-700 font-mono font-extrabold text-xs text-white">
                        <td className="p-3 sticky left-0 bg-slate-900 border-r border-slate-800">
                          TOTAL ({filteredCarretaKmsRows.length})
                        </td>
                        <td className="p-3 border-r border-slate-800 font-sans text-slate-400 text-[11px]">
                          Consolidado
                        </td>
                        {carretaKmsMatrix.months.map((m) => {
                          const sumMes = filteredCarretaKmsRows.reduce(
                            (acc, r) => acc + (r.kmPorMes[m.mesKey] || 0),
                            0
                          );
                          return (
                            <td
                              key={`tot-mes-${m.mesKey}`}
                              className="p-3 text-right whitespace-nowrap border-r border-slate-800/60 text-amber-300"
                            >
                              {formatNumber(sumMes, 0)} km
                            </td>
                          );
                        })}
                        <td className="p-3 text-right text-blue-300 bg-blue-500/15 border-r border-slate-800 whitespace-nowrap">
                          {formatNumber(
                            filteredCarretaKmsRows.reduce((acc, r) => acc + r.totalKm, 0),
                            0
                          )}{' '}
                          km
                        </td>
                        <td className="p-3 text-center text-slate-400 border-r border-slate-800">-</td>
                        <td className="p-3 text-right text-emerald-300 bg-emerald-500/15 whitespace-nowrap">
                          {formatNumber(
                            (() => {
                              const comMedia = filteredCarretaKmsRows.filter((r) => r.mediaMensalKm > 0);
                              if (comMedia.length === 0) return 0;
                              return (
                                comMedia.reduce((acc, r) => acc + r.mediaMensalKm, 0) / comMedia.length
                              );
                            })(),
                            1
                          )}{' '}
                          km
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* -------------------- ABA 4: RANKING & DIAGNÓSTICOS -------------------- */}
          {activeTab === 'ranking' && (
            <div className="space-y-6">
              
              {/* ALERTA DE QUEDA DE HODÔMETRO (SE HOUVER) */}
              {analysis.diagnostics.veiculosComQuedaHodometro.length > 0 && (
                <div className="p-4 bg-rose-950/40 border-2 border-rose-500/50 rounded-2xl shadow-xl space-y-3">
                  <div className="flex items-center gap-2.5 text-rose-300">
                    <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                    <div>
                      <h5 className="font-black text-sm uppercase">
                        Auditoria: Veículos com Queda de Hodômetro ({analysis.diagnostics.veiculosComQuedaHodometro.length} Alertas)
                      </h5>
                      <p className="text-xs text-rose-200/80">
                        O hodômetro de um veículo nunca deve diminuir entre lançamentos consecutivos. Isso indica um possível erro de digitação no sistema.
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-rose-900/60 rounded-xl bg-slate-950">
                    <table className="w-full text-left text-xs font-mono">
                      <thead>
                        <tr className="bg-rose-950/60 text-rose-200 text-[11px] uppercase">
                          <th className="p-2.5">PLACA</th>
                          <th className="p-2.5">TIPO</th>
                          <th className="p-2.5">DATA ANTERIOR</th>
                          <th className="p-2.5 text-right">HODÔMETRO ANTERIOR</th>
                          <th className="p-2.5">DATA ATUAL</th>
                          <th className="p-2.5 text-right text-rose-400">HODÔMETRO MENOR</th>
                          <th className="p-2.5 text-right text-rose-400 font-bold">DIFERENÇA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rose-900/40 text-[11px]">
                        {analysis.diagnostics.veiculosComQuedaHodometro.map((q, idx) => (
                          <tr key={`drop-${q.placa}-${idx}`} className="hover:bg-rose-950/30">
                            <td className="p-2.5 font-bold text-white">{q.placa}</td>
                            <td className="p-2.5 font-sans text-slate-300">{q.tipo}</td>
                            <td className="p-2.5 text-slate-400">{q.dataAnterior.split('-').reverse().join('/')}</td>
                            <td className="p-2.5 text-right text-slate-200 font-bold">{formatNumber(q.hodometroAnterior, 0)} km</td>
                            <td className="p-2.5 text-slate-400">{q.dataAtual.split('-').reverse().join('/')}</td>
                            <td className="p-2.5 text-right text-rose-400 font-bold">{formatNumber(q.hodometroAtual, 0)} km</td>
                            <td className="p-2.5 text-right text-rose-400 font-black">-{formatNumber(q.quedaKm, 0)} km</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* GRID DE RANKINGS: MAIOR RODAGEM / MENOR RODAGEM */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                
                {/* 1. TOP 10 MAIOR RODAGEM */}
                <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="font-extrabold text-xs uppercase tracking-wider text-slate-200 flex items-center gap-2">
                      <Award className="w-4 h-4 text-amber-400" />
                      Top 10 Maior Rodagem (Km)
                    </h5>
                    <span className="text-[10px] text-slate-400 font-mono">Mais rodados</span>
                  </div>

                  <div className="space-y-1.5 font-mono text-xs">
                    {analysis.diagnostics.top10MaiorRodagem.map((v, idx) => (
                      <div
                        key={`top-maior-${v.mesKey}-${v.tipo}-${v.placa}-${idx}`}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-900/80 border border-slate-800/80 hover:border-slate-700"
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                            idx === 0 ? 'bg-amber-400 text-slate-950' :
                            idx === 1 ? 'bg-slate-300 text-slate-950' :
                            idx === 2 ? 'bg-amber-700 text-white' : 'bg-slate-800 text-slate-400'
                          }`}>
                            {idx + 1}
                          </span>
                          <span className="font-bold text-white">{v.placa}</span>
                          <span className="text-[10px] text-slate-400 font-sans">
                            ({v.tipo}{selectedMesKey === 'TODOS' ? ` • ${v.mes}` : ''})
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-black text-blue-400">{formatNumber(v.rodagemKm, 0)} km</span>
                          <span className="text-[10px] text-slate-500 ml-1">({v.quantidadeLancamentos} lanç.)</span>
                        </div>
                      </div>
                    ))}
                    {analysis.diagnostics.top10MaiorRodagem.length === 0 && (
                      <p className="text-xs text-slate-500 p-4 text-center">Nenhum veículo com rodagem no mês.</p>
                    )}
                  </div>
                </div>

                {/* 2. TOP 10 MENOR RODAGEM */}
                <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="font-extrabold text-xs uppercase tracking-wider text-slate-200 flex items-center gap-2">
                      <Gauge className="w-4 h-4 text-slate-400" />
                      Top 10 Menor Rodagem (Km)
                    </h5>
                    <span className="text-[10px] text-slate-400 font-mono">Menos rodados</span>
                  </div>

                  <div className="space-y-1.5 font-mono text-xs">
                    {analysis.diagnostics.top10MenorRodagem.map((v, idx) => (
                      <div
                        key={`top-menor-${v.mesKey}-${v.tipo}-${v.placa}-${idx}`}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-900/80 border border-slate-800/80 hover:border-slate-700"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center text-[10px] font-black">
                            {idx + 1}
                          </span>
                          <span className="font-bold text-white">{v.placa}</span>
                          <span className="text-[10px] text-slate-400 font-sans">
                            ({v.tipo}{selectedMesKey === 'TODOS' ? ` • ${v.mes}` : ''})
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-black text-indigo-300">{formatNumber(v.rodagemKm, 0)} km</span>
                          <span className="text-[10px] text-slate-500 ml-1">({v.quantidadeLancamentos} lanç.)</span>
                        </div>
                      </div>
                    ))}
                    {analysis.diagnostics.top10MenorRodagem.length === 0 && (
                      <p className="text-xs text-slate-500 p-4 text-center">Nenhum veículo com rodagem no mês.</p>
                    )}
                  </div>
                </div>

                {/* 3. TOP 10 MAIOR UTILIZAÇÃO DE HORÍMETRO */}
                <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="font-extrabold text-xs uppercase tracking-wider text-slate-200 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-cyan-400" />
                      Top 10 Maior Horímetro (Horas Trabalhadas)
                    </h5>
                    <span className="text-[10px] text-slate-400 font-mono">Carretas / Horímetro</span>
                  </div>

                  <div className="space-y-1.5 font-mono text-xs">
                    {analysis.diagnostics.top10MaiorHorimetro.map((v, idx) => (
                      <div
                        key={`top-horimetro-${v.mesKey}-${v.tipo}-${v.placa}-${idx}`}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-900/80 border border-slate-800/80 hover:border-slate-700"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center text-[10px] font-black">
                            {idx + 1}
                          </span>
                          <span className="font-bold text-white">{v.placa}</span>
                          <span className="text-[10px] text-slate-400 font-sans">
                            ({v.tipo}{selectedMesKey === 'TODOS' ? ` • ${v.mes}` : ''})
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-black text-cyan-400">{formatNumber(v.horasTrabalhadas, 1)} h</span>
                          <span className="text-[10px] text-slate-500 ml-1">({v.quantidadeLancamentos} lanç.)</span>
                        </div>
                      </div>
                    ))}
                    {analysis.diagnostics.top10MaiorHorimetro.length === 0 && (
                      <p className="text-xs text-slate-500 p-4 text-center">Nenhum veículo com horas trabalhadas no mês.</p>
                    )}
                  </div>
                </div>

                {/* 4. TOP 10 VEÍCULOS MAIS UTILIZADOS */}
                <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="font-extrabold text-xs uppercase tracking-wider text-slate-200 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                      Top 10 Mais Utilizados (Frequência)
                    </h5>
                    <span className="text-[10px] text-slate-400 font-mono">Por número de viagens</span>
                  </div>

                  <div className="space-y-1.5 font-mono text-xs">
                    {analysis.diagnostics.top10MaisUtilizados.map((v, idx) => (
                      <div
                        key={`top-freq-${v.mesKey}-${v.tipo}-${v.placa}-${idx}`}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-900/80 border border-slate-800/80 hover:border-slate-700"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center text-[10px] font-black">
                            {idx + 1}
                          </span>
                          <span className="font-bold text-white">{v.placa}</span>
                          <span className="text-[10px] text-slate-400 font-sans">
                            ({v.tipo}{selectedMesKey === 'TODOS' ? ` • ${v.mes}` : ''})
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-black text-emerald-400">{v.quantidadeLancamentos} viagens</span>
                          <span className="text-[10px] text-slate-400 ml-1">({formatNumber(v.totalLitros, 0)} L)</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>

              {/* AUDITORIAS ESPECÍFICAS: VEÍCULOS SEM APONTAMENTO & HORÍMETRO ZERADO */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                
                {/* Veículos da Frota sem Apontamento no Mês */}
                <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="font-extrabold text-xs uppercase tracking-wider text-amber-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-400" />
                      Veículos Sem Apontamento no Mês ({analysis.diagnostics.veiculosSemApontamento.length})
                    </h5>
                    <span className="text-[10px] text-slate-400 font-mono">Sem viagens registradas</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Veículos cadastrados na frota que não tiveram nenhum lançamento no mês selecionado:
                  </p>

                  <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-1 font-mono text-xs">
                    {analysis.diagnostics.veiculosSemApontamento.map((v, idx) => (
                      <span
                        key={`sem-apont-${v.tipo}-${v.placa}-${idx}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 text-[11px]"
                      >
                        {v.tipo === 'Carreta' ? (
                          <Snowflake className="w-3 h-3 text-cyan-400 shrink-0" />
                        ) : (
                          <Truck className="w-3 h-3 text-blue-400 shrink-0" />
                        )}
                        <span className="font-bold">{v.placa}</span>
                        <span className="text-[9px] text-slate-500 uppercase">({v.tipo})</span>
                      </span>
                    ))}
                    {analysis.diagnostics.veiculosSemApontamento.length === 0 && (
                      <p className="text-xs text-emerald-400 font-bold p-3">
                        ✓ 100% dos veículos cadastrados na frota tiveram apontamentos registrados neste mês!
                      </p>
                    )}
                  </div>
                </div>

                {/* Veículos com Horímetro Zerado */}
                <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="font-extrabold text-xs uppercase tracking-wider text-slate-300 flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-cyan-400" />
                      Veículos Com Horímetro Zerado ({analysis.diagnostics.veiculosComHorimetroZerado.length})
                    </h5>
                    <span className="text-[10px] text-slate-400 font-mono">0 horas</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Veículos que realizaram abastecimento no mês sem apontamento de horas de horímetro:
                  </p>

                  <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-1 font-mono text-xs">
                    {analysis.diagnostics.veiculosComHorimetroZerado.map((v, idx) => (
                      <span
                        key={`zerado-${v.mesKey}-${v.tipo}-${v.placa}-${idx}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 text-[11px]"
                      >
                        <span className="font-bold">{v.placa}</span>
                        <span className="text-[9px] text-slate-500">
                          ({v.tipo}{selectedMesKey === 'TODOS' ? ` • ${v.mes}` : ''})
                        </span>
                      </span>
                    ))}
                    {analysis.diagnostics.veiculosComHorimetroZerado.length === 0 && (
                      <p className="text-xs text-slate-500 p-3">Nenhum veículo com horímetro zerado.</p>
                    )}
                  </div>
                </div>

              </div>

            </div>
          )}

        </div>

      </div>
    </div>
  );
};
