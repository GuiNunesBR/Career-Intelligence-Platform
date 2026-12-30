import React, { useState } from 'react';
import { Job, FitAnalysis, EvidenceType, FitDimensions } from '../shared/types.js';
import { fitBand, headlineScore } from '../shared/fitScore.js';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  BookmarkPlus,
  RefreshCw,
  Trash2,
} from 'lucide-react';

const DIMENSION_LABELS: Array<[keyof FitDimensions, string]> = [
  ['functionalFit', 'Funcional'],
  ['technicalFit', 'Técnico / Ferramentas'],
  ['domainFit', 'Domínio / Setor'],
  ['seniorityScopeFit', 'Senioridade'],
  ['leadershipFit', 'Liderança'],
  ['stakeholderFit', 'Stakeholders'],
  ['languageFit', 'Idiomas'],
  ['evidenceStrength', 'Força da evidência'],
  ['transferability', 'Transferibilidade'],
];

interface FitAnalysisViewProps {
  job: Job;
  jobs?: Job[];
  analysis: FitAnalysis;
  onSelectJob?: (jobId: string) => void;
  onDeleteJob?: (jobId: string) => Promise<void> | void;
  onNavigateToTailoring: (jobId: string) => void;
  onSaveAsApplication: (jobId: string) => void;
  onReanalyze: (jobId: string) => void;
  isReanalyzing?: boolean;
}

export const FitAnalysisView: React.FC<FitAnalysisViewProps> = ({
  job,
  jobs = [],
  analysis,
  onSelectJob,
  onDeleteJob,
  onNavigateToTailoring,
  onSaveAsApplication,
  onReanalyze,
  isReanalyzing,
}) => {
  const [filterType, setFilterType] = useState<string>('all');
  const [isDeleting, setIsDeleting] = useState(false);

  const filteredMatrix = analysis.evidenceMatrix.filter((item) => {
    if (filterType === 'all') return true;
    return item.evidenceType === filterType;
  });

  const getBadgeStyle = (type: EvidenceType) => {
    switch (type) {
      case 'direct':
        return 'text-emerald-800 bg-emerald-50 border border-emerald-200';
      case 'derived':
        return 'text-blue-800 bg-blue-50 border border-blue-200';
      case 'transferable':
        return 'text-amber-800 bg-amber-50 border border-amber-200';
      case 'gap':
        return 'text-rose-800 bg-rose-50 border border-rose-200';
      case 'unknown':
      default:
        return 'text-neutral-700 bg-neutral-100 border border-neutral-200';
    }
  };

  const getBadgeLabel = (type: EvidenceType) => {
    switch (type) {
      case 'direct':
        return 'Evidência Direta';
      case 'derived':
        return 'Evidência Derivada';
      case 'transferable':
        return 'Competência Transferível';
      case 'gap':
        return 'Gap de Domínio / Ausência';
      case 'unknown':
        return 'Não Mapeado no Lake';
    }
  };

  const dims = analysis.dimensions;
  const overall = headlineScore(analysis);

  return (
    <div className="space-y-6">
      {/* Header & Job Meta */}
      <div className="bg-white border border-neutral-200 rounded-lg p-6">
        {jobs.length > 1 && onSelectJob && (
          <div className="mb-3 pb-3 border-b border-neutral-100 flex items-center justify-between gap-2 text-xs">
            <span className="text-neutral-500 font-medium">Vaga selecionada:</span>
            <select
              value={job.id}
              onChange={(e) => onSelectJob(e.target.value)}
              className="border border-neutral-300 rounded px-2.5 py-1 bg-white text-neutral-800 max-w-md w-full sm:w-auto"
              aria-label="Selecionar vaga analisada"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} — {j.company} ({j.location})
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
          <div>
            <div className="flex items-center gap-2 text-xs text-neutral-500 mb-1">
              <span className="font-semibold text-neutral-900">{job.company}</span>
              <span aria-hidden="true">·</span>
              <span>{job.seniority}</span>
              <span aria-hidden="true">·</span>
              <span>{job.location}</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Análise de Fit: {job.title}
            </h1>
            <p className="text-xs text-neutral-500 mt-1">
              Mapeamento auditável contra o Career Lake · Gerado em {new Date(analysis.createdAt).toLocaleDateString()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => onReanalyze(job.id)}
              disabled={isReanalyzing}
              className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 rounded hover:bg-neutral-50 transition-colors flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isReanalyzing ? 'animate-spin' : ''}`} />
              <span>Reanalisar</span>
            </button>

            <button
              onClick={() => onSaveAsApplication(job.id)}
              className="px-3.5 py-2 text-xs font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded transition-colors flex items-center gap-1.5"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Salvar em Candidaturas</span>
            </button>

            <button
              onClick={() => onNavigateToTailoring(job.id)}
              className="px-4 py-2 text-xs font-semibold text-white bg-neutral-900 rounded hover:bg-neutral-800 transition-colors flex items-center gap-1.5"
            >
              <span>Gerar CV Sob Medida</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            {onDeleteJob && (
              <button
                onClick={async () => {
                  setIsDeleting(true);
                  try {
                    await onDeleteJob(job.id);
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                disabled={isDeleting}
                className="p-2 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 border border-neutral-200 rounded transition-colors disabled:opacity-50"
                title="Excluir vaga"
                aria-label="Excluir vaga"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Executive Summary */}
        <div className="pt-4 flex flex-col md:flex-row gap-6">
          {overall !== null && (
            <div className="shrink-0 text-center">
              <div className="text-3xl font-bold text-neutral-900">{overall}</div>
              <div className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Fit {fitBand(overall)}</div>
            </div>
          )}
          <div>
            <h2 className="text-xs font-semibold text-neutral-700 uppercase tracking-wider mb-1.5">
              Diagnóstico Executivo de Aderência
            </h2>
            <p className="text-xs text-neutral-700 leading-relaxed max-w-4xl whitespace-pre-line">
              {analysis.overallSummary}
            </p>
          </div>
        </div>

        {/* Per-dimension scores, computed from the matrix below */}
        <div className="mt-4 pt-4 border-t border-neutral-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-3">
          {DIMENSION_LABELS.map(([key, label]) => {
            const value = dims[key];
            return (
              <div key={key}>
                <div className="flex justify-between text-[11px] text-neutral-600 mb-1">
                  <span>{label}</span>
                  <span className="font-mono font-semibold">{value === null || value === undefined ? 'n/a' : `${value}%`}</span>
                </div>
                <div className="h-1.5 bg-neutral-100 rounded">
                  {value !== null && value !== undefined && (
                    <div className="h-1.5 bg-neutral-800 rounded" style={{ width: `${value}%` }} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[10px] text-neutral-400">
          n/a = a vaga não tem requisitos nessa dimensão. Scores calculados a partir da classificação de cada requisito.
        </p>
      </div>


      {/* Synthesis Columns: Matches, Transferable & Gaps */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Strong Direct Matches */}
        <div className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center gap-2 pb-2.5 border-b border-neutral-100 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Aderência Direta Comprovada</span>
          </div>
          <ul className="mt-3 space-y-2 text-xs text-neutral-700">
            {analysis.strongMatches.map((m, idx) => (
              <li key={idx} className="flex items-start gap-1.5 leading-snug">
                <span className="text-emerald-600 font-bold shrink-0">✓</span>
                <span>{m}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Transferable Competencies */}
        <div className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center gap-2 pb-2.5 border-b border-neutral-100 text-xs font-semibold text-amber-800">
            <TrendingUp className="w-4 h-4 text-amber-600" />
            <span>Transferibilidade Funcional</span>
          </div>
          <ul className="mt-3 space-y-2 text-xs text-neutral-700">
            {analysis.transferableExperiences.map((t, idx) => (
              <li key={idx} className="flex items-start gap-1.5 leading-snug">
                <span className="text-amber-600 font-bold shrink-0">↔</span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Domain Gaps */}
        <div className="bg-white border border-neutral-200 rounded-lg p-5">
          <div className="flex items-center gap-2 pb-2.5 border-b border-neutral-100 text-xs font-semibold text-rose-800">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <span>Gaps de Domínio / Ausências</span>
          </div>
          <ul className="mt-3 space-y-2 text-xs text-neutral-700">
            {analysis.domainGaps.map((g, idx) => (
              <li key={idx} className="flex items-start gap-1.5 leading-snug">
                <span className="text-rose-600 font-bold shrink-0">✕</span>
                <span>{g}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* THE EVIDENCE MATRIX (Primary Audit Table) */}
      <div className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-neutral-900">Evidence Matrix (Matriz Probatória)</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Auditoria linha por linha: cada requisito da vaga mapeado à sua fonte no Career Lake
            </p>
          </div>

          {/* Interactive filter tabs */}
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-md overflow-x-auto text-xs">
            <button
              onClick={() => setFilterType('all')}
              className={`px-3 py-1 font-medium rounded transition-colors whitespace-nowrap ${
                filterType === 'all' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              Todos ({analysis.evidenceMatrix.length})
            </button>
            <button
              onClick={() => setFilterType('direct')}
              className={`px-3 py-1 font-medium rounded transition-colors whitespace-nowrap ${
                filterType === 'direct' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              Diretos
            </button>
            <button
              onClick={() => setFilterType('transferable')}
              className={`px-3 py-1 font-medium rounded transition-colors whitespace-nowrap ${
                filterType === 'transferable' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              Transferíveis
            </button>
            <button
              onClick={() => setFilterType('gap')}
              className={`px-3 py-1 font-medium rounded transition-colors whitespace-nowrap ${
                filterType === 'gap' ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
              }`}
            >
              Gaps
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 uppercase font-semibold text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4 w-1/4">Requisito da Vaga</th>
                <th className="py-3 px-4 w-1/3">Evidência no Career Lake</th>
                <th className="py-3 px-4">Classificação</th>
                <th className="py-3 px-4">Força</th>
                <th className="py-3 px-4">Origem & Notas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredMatrix.map((item, idx) => (
                <tr key={idx} className="hover:bg-neutral-50/80 transition-colors align-top">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-neutral-900">{item.requirementDescription}</p>
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 mt-1">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{item.importance}</span>
                    </div>
                  </td>

                  <td className="py-3 px-4">
                    <p className="text-neutral-800 leading-snug">{item.evidenceFound}</p>
                    {item.sourceReferences && item.sourceReferences.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {item.sourceReferences.map((ref, rIdx) => (
                          <span
                            key={rIdx}
                            className="text-[10px] text-neutral-500 font-mono bg-neutral-100 px-1.5 py-0.5 rounded"
                          >
                            Ref: {ref.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${getBadgeStyle(item.evidenceType)}`}>
                      {getBadgeLabel(item.evidenceType)}
                    </span>
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap font-mono capitalize text-neutral-700">
                    {item.strength}
                  </td>

                  <td className="py-3 px-4 text-neutral-600 text-[11px] leading-relaxed">
                    {item.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recommended Strategy */}
      <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-5">
        <h3 className="text-xs font-semibold text-neutral-900 uppercase tracking-wider mb-2">
          Estratégia Recomendada para o Currículo
        </h3>
        <ul className="space-y-1.5 text-xs text-neutral-700">
          {analysis.recommendedCvFocus.map((rec, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="font-semibold text-neutral-900">0{idx + 1}.</span>
              <span>{rec}</span>
            </li>
          ))}
        </ul>

        <div className="mt-4 pt-3 border-t border-neutral-200 flex justify-end">
          <button
            onClick={() => onNavigateToTailoring(job.id)}
            className="px-4 py-2 text-xs font-semibold text-white bg-neutral-900 rounded hover:bg-neutral-800 transition-colors flex items-center gap-1.5"
          >
            <span>Prosseguir para Tailoring do Currículo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
