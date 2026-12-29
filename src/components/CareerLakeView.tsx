import React, { useState } from 'react';
import {
  UserCareerLake,
  CareerProfile,
  Certification,
  Experience,
  Project,
  Skill,
  Evidence,
  EvidenceType,
  EvidenceConfidence,
} from '../shared/types.js';
import { normalizeForMatch } from '../shared/text.js';
import {
  Database,
  Plus,
  Search,
  Briefcase,
  Layers,
  Award,
  Edit2,
  Trash2,
  Globe,
  FileText
  } from 'lucide-react';

interface CareerLakeViewProps {
  lake: UserCareerLake;
  onAddExperience: (exp: Omit<Experience, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onAddProject: (proj: Omit<Project, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onAddSkill: (skill: Omit<Skill, 'id' | 'userId'>) => Promise<void>;
  onAddEvidence: (ev: Omit<Evidence, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  onUpdateProfile?: (updates: Partial<CareerProfile>) => Promise<void>;
  onUpdateExperience?: (id: string, updates: Partial<Omit<Experience, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  onUpdateProject?: (id: string, updates: Partial<Omit<Project, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  onUpdateSkill?: (id: string, updates: Partial<Omit<Skill, 'id' | 'userId'>>) => Promise<void>;
  onUpdateEvidence?: (id: string, updates: Partial<Omit<Evidence, 'id' | 'userId' | 'createdAt'>>) => Promise<void>;
  onRunAudit: () => void;
  onUploadCV?: (file: File) => Promise<void>;
  onDeleteRecord?: (entity: 'experience' | 'project' | 'skill' | 'evidence', id: string) => Promise<void>;
  /** Result of the last CV import (counts and warnings to review). */
  importReport?: {
    experiences?: number;
    evidences?: number;
    projects?: number;
    skills?: number;
    lowConfidence?: string[];
    warnings?: string[];
    merge?: { created: number; updated: number; removed: number; keptWithManualEvidence: string[] };
  } | null;
  onDismissImportReport?: () => void;
}

export const CareerLakeView: React.FC<CareerLakeViewProps> = ({
  lake,
  onAddExperience,
  onAddProject,
  onAddSkill,
  onAddEvidence,
  onUpdateProfile,
  onUpdateExperience,
  onUpdateProject,
  onUpdateSkill,
  onUpdateEvidence,
  onUploadCV,
  onDeleteRecord,
  importReport,
  onDismissImportReport,
}) => {
  const confirmDelete = (entity: 'experience' | 'project' | 'skill' | 'evidence', id: string, label: string) => {
    if (!onDeleteRecord) return;
    const extra = entity === 'experience' ? ' As evidências vinculadas também serão removidas.' : '';
    if (window.confirm(`Remover "${label}" do Career Lake?${extra}`)) onDeleteRecord(entity, id);
  };

  /** Evidences that mention a skill (as a tool or in the statement). */
  const evidencesForSkill = (skillName: string) => {
    const key = normalizeForMatch(skillName);
    return (lake.evidences || []).filter(
      (ev) =>
        (ev.tools || []).some((t) => normalizeForMatch(t) === key) ||
        ` ${normalizeForMatch(ev.statement)} `.includes(` ${key} `)
    );
  };
  const [activeTab, setActiveTab] = useState<'evidences' | 'experiences' | 'projects' | 'skills' | 'languages' | 'profile'>('profile');
  const [isUploading, setIsUploading] = useState(false);
  const [evidenceFilter, setEvidenceFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state (create & edit)
  const [isEvidenceModalOpen, setIsEvidenceModalOpen] = useState(false);
  const [editingEvidenceId, setEditingEvidenceId] = useState<string | null>(null);
  const [isExpModalOpen, setIsExpModalOpen] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);

  // Profile & Contact edit state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profHeadline, setProfHeadline] = useState('');
  const [profSummary, setProfSummary] = useState('');
  const [profLocation, setProfLocation] = useState('');
  const [profTargetRoles, setProfTargetRoles] = useState('');
  const [profFullName, setProfFullName] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profLinkedin, setProfLinkedin] = useState('');
  const [profCity, setProfCity] = useState('');
  const [profState, setProfState] = useState('');
  const [profCountry, setProfCountry] = useState('');
  const [profAvailability, setProfAvailability] = useState('');
  const [profCertifications, setProfCertifications] = useState<Certification[]>([]);

  // Evidence Form state
  const [newEvStatement, setNewEvStatement] = useState('');
  const [newEvMetric, setNewEvMetric] = useState('');
  const [newEvSource, setNewEvSource] = useState('');
  const [newEvType, setNewEvType] = useState<EvidenceType>('direct');
  const [newEvConfidence, setNewEvConfidence] = useState<EvidenceConfidence>('high');
  const [newEvDomain, setNewEvDomain] = useState('');
  const [newEvExpId, setNewEvExpId] = useState('');

  // Experience Form state
  const [newExpCompany, setNewExpCompany] = useState('');
  const [newExpTitle, setNewExpTitle] = useState('');
  const [newExpDomain, setNewExpDomain] = useState('');
  const [newExpLocation, setNewExpLocation] = useState('');
  const [newExpStartDate, setNewExpStartDate] = useState('');
  const [newExpEndDate, setNewExpEndDate] = useState('');
  const [newExpIsCurrent, setNewExpIsCurrent] = useState(true);
  const [newExpDesc, setNewExpDesc] = useState('');

  // Skill Form state
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategory, setNewSkillCategory] = useState<any>('Functional');
  const [newSkillProficiency, setNewSkillProficiency] = useState<any>('Advanced');
  const [newSkillYears, setNewSkillYears] = useState(5);

  // Project Form state
  const [projName, setProjName] = useState('');
  const [projDomain, setProjDomain] = useState('');
  const [projScope, setProjScope] = useState('');
  const [projDescription, setProjDescription] = useState('');
  const [projMetrics, setProjMetrics] = useState('');
  const [projTechnologies, setProjTechnologies] = useState('');

  const startEditProfile = () => {
    const p = lake.profile;
    const c = p?.contact || {};
    setProfHeadline(p?.headline || '');
    setProfSummary(p?.summary || '');
    setProfLocation(p?.location || '');
    setProfTargetRoles((p?.targetRoles || []).join(', '));
    setProfFullName(c.fullName || '');
    setProfEmail(c.email || '');
    setProfPhone(c.phone || '');
    setProfLinkedin(c.linkedin || '');
    setProfCity(c.city || '');
    setProfState(c.state || '');
    setProfCountry(c.country || '');
    setProfAvailability(c.availability || '');
    setProfCertifications(p?.certifications ? p.certifications.map((cert) => ({ ...cert })) : []);
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateProfile) return;
    setIsSavingProfile(true);
    try {
      await onUpdateProfile({
        headline: profHeadline.trim(),
        summary: profSummary.trim(),
        location: profLocation.trim(),
        targetRoles: profTargetRoles
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        contact: {
          ...(lake.profile?.contact || {}),
          fullName: profFullName.trim() || undefined,
          email: profEmail.trim() || undefined,
          phone: profPhone.trim() || undefined,
          linkedin: profLinkedin.trim() || undefined,
          city: profCity.trim() || undefined,
          state: profState.trim() || undefined,
          country: profCountry.trim() || undefined,
          availability: profAvailability.trim() || undefined,
        },
        certifications: profCertifications
          .map((c) => ({ name: c.name.trim(), issuer: c.issuer.trim(), year: c.year.trim() }))
          .filter((c) => c.name.length > 0),
      });
      setIsEditingProfile(false);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const openEditEvidence = (ev: Evidence) => {
    setEditingEvidenceId(ev.id);
    setNewEvStatement(ev.statement);
    setNewEvMetric(ev.metric || '');
    setNewEvSource(ev.source);
    setNewEvType(ev.type);
    setNewEvConfidence(ev.confidence);
    setNewEvDomain(ev.domainTag || '');
    setNewEvExpId(ev.experienceId || '');
    setIsEvidenceModalOpen(true);
  };

  const openEditExperience = (exp: Experience) => {
    setEditingExpId(exp.id);
    setNewExpCompany(exp.company);
    setNewExpTitle(exp.title);
    setNewExpDomain(exp.domain || '');
    setNewExpLocation(exp.location || '');
    setNewExpStartDate(exp.startDate || '');
    setNewExpEndDate(exp.endDate || '');
    setNewExpIsCurrent(Boolean(exp.isCurrent));
    setNewExpDesc(exp.description || '');
    setIsExpModalOpen(true);
  };

  const openEditSkill = (skill: Skill) => {
    setEditingSkillId(skill.id);
    setNewSkillName(skill.name);
    setNewSkillCategory(skill.category);
    setNewSkillProficiency(skill.proficiency);
    setNewSkillYears(skill.yearsExperience);
    setIsSkillModalOpen(true);
  };

  const openCreateProject = () => {
    setEditingProjectId(null);
    setProjName('');
    setProjDomain('');
    setProjScope('');
    setProjDescription('');
    setProjMetrics('');
    setProjTechnologies('');
    setIsProjectModalOpen(true);
  };

  const openEditProject = (proj: Project) => {
    setEditingProjectId(proj.id);
    setProjName(proj.name);
    setProjDomain(proj.domain || '');
    setProjScope(proj.scope || '');
    setProjDescription(proj.description || '');
    setProjMetrics(proj.metrics || '');
    setProjTechnologies((proj.technologies || []).join(', '));
    setIsProjectModalOpen(true);
  };

  const filteredEvidences = (lake.evidences || []).filter((ev) => {
    const matchesFilter = evidenceFilter === 'all' || ev.type === evidenceFilter;
    const matchesSearch =
      ev.statement.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (ev.metric && ev.metric.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (ev.domainTag && ev.domainTag.toLowerCase().includes(searchQuery.toLowerCase())) ||
      ev.source.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const handleCreateEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEvStatement.trim() || !newEvSource.trim()) return;

    const payload = {
      statement: newEvStatement.trim(),
      metric: newEvMetric.trim() || undefined,
      source: newEvSource.trim(),
      type: newEvType,
      confidence: newEvConfidence,
      domainTag: newEvDomain.trim() || undefined,
      experienceId: newEvExpId || undefined,
    };

    if (editingEvidenceId && onUpdateEvidence) {
      await onUpdateEvidence(editingEvidenceId, payload);
    } else {
      await onAddEvidence(payload);
    }

    setEditingEvidenceId(null);
    setNewEvStatement('');
    setNewEvMetric('');
    setNewEvSource('');
    setNewEvDomain('');
    setIsEvidenceModalOpen(false);
  };

  const handleCreateExperience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpCompany.trim() || !newExpTitle.trim()) return;

    const payload = {
      company: newExpCompany.trim(),
      title: newExpTitle.trim(),
      domain: newExpDomain.trim(),
      location: newExpLocation.trim(),
      startDate: newExpStartDate,
      endDate: newExpIsCurrent ? undefined : newExpEndDate.trim() || undefined,
      isCurrent: newExpIsCurrent,
      employmentType: 'full-time' as const,
      description: newExpDesc.trim(),
    };

    if (editingExpId && onUpdateExperience) {
      await onUpdateExperience(editingExpId, payload);
    } else {
      await onAddExperience(payload);
    }

    setEditingExpId(null);
    setNewExpCompany('');
    setNewExpTitle('');
    setNewExpLocation('');
    setNewExpEndDate('');
    setNewExpIsCurrent(true);
    setNewExpDesc('');
    setIsExpModalOpen(false);
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;

    const payload = {
      name: newSkillName.trim(),
      category: newSkillCategory,
      proficiency: newSkillProficiency,
      yearsExperience: Number(newSkillYears) || 0,
    };

    if (editingSkillId && onUpdateSkill) {
      await onUpdateSkill(editingSkillId, payload);
    } else {
      await onAddSkill(payload);
    }

    setEditingSkillId(null);
    setNewSkillName('');
    setIsSkillModalOpen(false);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !projDescription.trim()) return;
    const technologies = projTechnologies
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const payload = {
      name: projName.trim(),
      domain: projDomain.trim() || 'Geral',
      scope: projScope.trim() || 'Equipe',
      description: projDescription.trim(),
      metrics: projMetrics.trim() || undefined,
      technologies: technologies.length ? technologies : ['N/A'],
    };

    if (editingProjectId && onUpdateProject) {
      await onUpdateProject(editingProjectId, payload);
    } else {
      await onAddProject(payload);
    }

    setEditingProjectId(null);
    setIsProjectModalOpen(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0] && onUploadCV) {
      try {
        setIsUploading(true);
        await onUploadCV(e.target.files[0]);
      } catch (err) {
        console.error('Upload falhou', err);
        alert('Falha ao processar o currículo.');
      } finally {
        setIsUploading(false);
        // Reset file input
        e.target.value = '';
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white border border-neutral-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-neutral-500 mb-1">
              <span>Fonte Única de Verdade</span>
              <span aria-hidden="true">·</span>
              <span>Auditável por Requisito</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Meu Career Lake
            </h1>
            <p className="text-sm text-neutral-600 mt-1 max-w-2xl">
              Repositório estruturado de experiências, métricas comprovadas e evidências. Toda afirmação feita pela plataforma é fundamentada nos registros deste Lake.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className={`px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors flex items-center gap-1.5 cursor-pointer ${isUploading ? 'opacity-50 pointer-events-none' : ''}`}>
              <Plus className="w-3.5 h-3.5" /> {isUploading ? 'Analisando...' : 'Carregar CV (PDF)'}
              <input type="file" accept=".pdf,application/pdf" className="hidden" onChange={handleFileUpload} disabled={isUploading} />
            </label>
            <button
              onClick={() => setIsEvidenceModalOpen(true)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-neutral-900 rounded-md hover:bg-neutral-800 transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Adicionar Evidência
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-neutral-200 mt-6 pt-2 overflow-x-auto text-xs font-medium">
          <button
            onClick={() => setActiveTab('evidences')}
            className={`pb-2.5 px-3 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'evidences'
                ? 'text-neutral-900 border-b-2 border-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Banco de Evidências ({(lake?.evidences || []).length})</span>
          </button>

          <button
            onClick={() => setActiveTab('experiences')}
            className={`pb-2.5 px-3 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'experiences'
                ? 'text-neutral-900 border-b-2 border-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Experiências ({(lake?.experiences || []).length})</span>
          </button>

          <button
            onClick={() => setActiveTab('projects')}
            className={`pb-2.5 px-3 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'projects'
                ? 'text-neutral-900 border-b-2 border-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Projetos & Escopos ({(lake?.projects || []).length})</span>
          </button>

          <button
            onClick={() => setActiveTab('skills')}
            className={`pb-2.5 px-3 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'skills'
                ? 'text-neutral-900 border-b-2 border-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Skills ({(lake?.skills || []).length})</span>
          </button>

          <button
            onClick={() => setActiveTab('languages')}
            className={`pb-2.5 px-3 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'languages'
                ? 'text-neutral-900 border-b-2 border-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Idiomas</span>
          </button>

          <button
            onClick={() => setActiveTab('profile')}
            className={`pb-2.5 px-3 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'profile'
                ? 'text-neutral-900 border-b-2 border-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Perfil & Formação</span>
          </button>
        </div>
      </div>

      {/* Review of the last CV import */}
      {importReport && (
        <div className="bg-white border border-amber-200 rounded-lg p-5 text-xs space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Revise a importação do currículo</h2>
              <p className="text-neutral-600 mt-0.5">
                {importReport.experiences ?? 0} experiência(s), {importReport.evidences ?? 0} evidência(s), {importReport.projects ?? 0} projeto(s) e {importReport.skills ?? 0} skill(s) importados
                {importReport.merge && (
                  <> · {importReport.merge.created} novo(s), {importReport.merge.updated} atualizado(s), {importReport.merge.removed} removido(s) por não estarem mais no CV</>
                )}
                .
              </p>
            </div>
            {onDismissImportReport && (
              <button onClick={onDismissImportReport} className="text-neutral-400 hover:text-neutral-700" aria-label="Fechar">✕</button>
            )}
          </div>
          {(importReport.warnings || []).length > 0 && (
            <ul className="space-y-1 text-amber-800">
              {(importReport.warnings || []).map((w, idx) => (
                <li key={idx}>• {w}</li>
              ))}
            </ul>
          )}
          {(importReport.merge?.keptWithManualEvidence || []).length > 0 && (
            <p className="text-neutral-600">
              Mantidos por terem evidências adicionadas por você: {importReport.merge!.keptWithManualEvidence.join(', ')}.
            </p>
          )}
          <p className="text-neutral-500">
            Corrija o que estiver errado removendo o registro (ícone de lixeira) e adicionando-o manualmente. Evidências com confiança LOW não foram encontradas literalmente no currículo.
          </p>
        </div>
      )}

      {/* TAB 1: EVIDENCES (Core Entity) */}
      {activeTab === 'evidences' && (
        <div className="space-y-4">
          {/* Filters & Search */}
          <div className="bg-white border border-neutral-200 rounded-lg p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-neutral-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por declaração, métrica ou fonte..."
                className="w-full pl-8 pr-3 py-1.5 border border-neutral-300 rounded-md focus:outline-none focus:ring-1 focus:ring-neutral-900 text-xs"
              />
            </div>

            {/* Segmented Buttons */}
            <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-md w-full sm:w-auto overflow-x-auto">
              <button
                onClick={() => setEvidenceFilter('all')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  evidenceFilter === 'all'
                    ? 'bg-white text-neutral-900 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Todas ({lake.evidences.length})
              </button>
              <button
                onClick={() => setEvidenceFilter('direct')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  evidenceFilter === 'direct'
                    ? 'bg-white text-neutral-900 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Diretas ({(lake.evidences || []).filter((e) => e.type === 'direct').length})
              </button>
              <button
                onClick={() => setEvidenceFilter('transferable')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  evidenceFilter === 'transferable'
                    ? 'bg-white text-neutral-900 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Transferíveis ({(lake.evidences || []).filter((e) => e.type === 'transferable').length})
              </button>
            </div>
          </div>

          {/* Evidence Items Grid */}
          <div className="space-y-3">
            {filteredEvidences.length === 0 ? (
              <div className="bg-white border border-neutral-200 rounded-lg p-10 text-center text-xs text-neutral-500">
                <p>Nenhuma evidência encontrada com os critérios informados.</p>
                <button
                  onClick={() => setIsEvidenceModalOpen(true)}
                  className="mt-3 px-3 py-1.5 bg-neutral-900 text-white rounded font-medium"
                >
                  Registrar Nova Evidência
                </button>
              </div>
            ) : (
              filteredEvidences.map((ev) => {
                const isDirect = ev.type === 'direct';
                const exp = (lake.experiences || []).find((e) => e.id === ev.experienceId);
                const proj = (lake.projects || []).find((p) => p.id === ev.projectId);

                return (
                  <div
                    key={ev.id}
                    className="bg-white border border-neutral-200 rounded-lg p-4 hover:border-neutral-300 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 text-xs text-neutral-500">
                          <span className="font-semibold text-neutral-900">
                            {isDirect ? 'Evidência Direta' : 'Competência Transferível'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={ev.confidence === 'low' ? 'text-amber-700 font-semibold' : ''}>
                            Confiança: {ev.confidence.toUpperCase()}
                          </span>
                          {ev.domainTag && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Domínio: {ev.domainTag}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-neutral-400 text-[11px]">ID: {ev.id}</span>
                        </div>

                        <p className="text-sm font-semibold text-neutral-900 leading-snug">
                          "{ev.statement}"
                        </p>

                        {ev.metric && (
                          <div className="text-xs text-neutral-700 bg-neutral-50 border border-neutral-200 px-2.5 py-1 rounded inline-block font-mono">
                            Métrica quantitativa: {ev.metric}
                          </div>
                        )}
                        {(ev.tools || []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 text-[11px] text-neutral-500">
                            {(ev.tools || []).map((t) => (
                              <span key={t} className="bg-neutral-100 px-2 py-0.5 rounded">{t}</span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {onUpdateEvidence && (
                          <button
                            onClick={() => openEditEvidence(ev)}
                            className="text-neutral-400 hover:text-neutral-900 transition-colors"
                            aria-label="Editar evidência"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeleteRecord && (
                          <button
                            onClick={() => confirmDelete('evidence', ev.id, ev.statement.slice(0, 60))}
                            className="text-neutral-400 hover:text-red-600 transition-colors"
                            aria-label="Remover evidência"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Source & Provenance Line */}
                    <div className="mt-3 pt-2.5 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-neutral-700">Fonte Auditável:</span>
                        <span>{ev.source}</span>
                      </div>

                      {(exp || proj) && (
                        <div className="flex items-center gap-2 text-neutral-500">
                          {exp && <span>Vinculado a: {exp.company}</span>}
                          {proj && <span>(Projeto: {proj.name})</span>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: EXPERIENCES */}
      {activeTab === 'experiences' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-neutral-500">Histórico profissional validado com cargos e responsabilidades.</p>
            <button
              onClick={() => {
                setEditingExpId(null);
                setNewExpCompany('');
                setNewExpTitle('');
                setNewExpDomain('');
                setNewExpLocation('');
                setNewExpStartDate('');
                setNewExpEndDate('');
                setNewExpIsCurrent(true);
                setNewExpDesc('');
                setIsExpModalOpen(true);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 rounded hover:bg-neutral-800 transition-colors flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Adicionar Experiência
            </button>
          </div>

          <div className="space-y-3">
            {(lake.experiences || []).map((exp) => {
              const expEvidences = (lake.evidences || []).filter((e) => e.experienceId === exp.id);
              return (
                <div key={exp.id} className="bg-white border border-neutral-200 rounded-lg p-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-neutral-900">{exp.title}</h3>
                      <p className="text-xs text-neutral-600 font-medium">{exp.company} · {exp.location}</p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex gap-2">
                        {onUpdateExperience && (
                          <button
                            onClick={() => openEditExperience(exp)}
                            className="text-neutral-400 hover:text-neutral-900 transition-colors"
                            aria-label="Editar experiência"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => confirmDelete('experience', exp.id, `${exp.title} — ${exp.company}`)}
                          className="text-neutral-400 hover:text-red-600 transition-colors"
                          aria-label="Remover experiência"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-xs font-mono text-neutral-500">
                        {exp.startDate || '—'} – {exp.isCurrent ? 'Presente' : exp.endDate || '—'}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-neutral-700 mt-2 leading-relaxed whitespace-pre-line">{exp.description}</p>

                  <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-xs text-neutral-500">
                    <span>Domínio: {exp.domain}</span>
                    <span className="font-medium text-neutral-800">
                      {expEvidences.length} evidência(s) vinculada(s)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: PROJECTS */}
      {activeTab === 'projects' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-neutral-500">Iniciativas, entregáveis e orçamentos executados.</p>
            <button
              onClick={openCreateProject}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 rounded hover:bg-neutral-800 transition-colors flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Adicionar Projeto
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(lake.projects || []).map((proj) => (
              <div key={proj.id} className="bg-white border border-neutral-200 rounded-lg p-5 space-y-2 relative">
                <div className="absolute top-4 right-4 flex gap-2">
                  {onUpdateProject && (
                    <button
                      onClick={() => openEditProject(proj)}
                      className="text-neutral-400 hover:text-neutral-900 transition-colors"
                      aria-label="Editar projeto"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => confirmDelete('project', proj.id, proj.name)}
                    className="text-neutral-400 hover:text-red-600 transition-colors"
                    aria-label="Remover projeto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <h3 className="text-sm font-bold text-neutral-900 pr-12">{proj.name}</h3>
                <p className="text-xs text-neutral-500">Domínio: {proj.domain}</p>
                <p className="text-xs text-neutral-700 leading-relaxed">{proj.description}</p>

                <div className="pt-2 text-xs">
                  <span className="font-semibold text-neutral-800">Escopo:</span> {proj.scope}
                </div>

                {proj.metrics && (
                  <div className="p-2 bg-neutral-50 border border-neutral-200 rounded text-xs font-mono text-neutral-800">
                    Impacto: {proj.metrics}
                  </div>
                )}

                <div className="pt-2 flex flex-wrap gap-1.5 text-[11px] text-neutral-500">
                  {(proj.technologies || []).map((t, idx) => (
                    <span key={idx} className="bg-neutral-100 px-2 py-0.5 rounded">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: SKILLS */}
      {activeTab === 'skills' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-neutral-500">Competências verificadas contra evidências do Career Lake.</p>
            <button
              onClick={() => {
                setEditingSkillId(null);
                setNewSkillName('');
                setIsSkillModalOpen(true);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 rounded hover:bg-neutral-800 transition-colors flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Adicionar Skill
            </button>
          </div>

          <div className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase font-semibold text-[10px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-4">Competência</th>
                  <th className="py-2.5 px-4">Categoria</th>
                  <th className="py-2.5 px-4">Proficiência</th>
                  <th className="py-2.5 px-4 text-right">Anos de Experiência</th>
                  <th className="py-2.5 px-4">Comprovação</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(lake.skills || []).map((skill) => {
                  const proofs = evidencesForSkill(skill.name);
                  return (
                  <tr key={skill.id} className="hover:bg-neutral-50 transition-colors">
                    <td className="py-3 px-4 font-semibold text-neutral-900">{skill.name}</td>
                    <td className="py-3 px-4 text-neutral-600">{skill.category}</td>
                    <td className="py-3 px-4 text-neutral-800 font-medium">{skill.proficiency}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-700">
                      {skill.yearsExperience} anos
                    </td>
                    <td className="py-3 px-4 text-neutral-600" title={proofs.map((p) => p.statement).join('\n')}>
                      {proofs.length ? `${proofs.length} evidência(s)` : <span className="text-neutral-400">Declarada (sem evidência)</span>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex justify-end gap-2">
                        {onUpdateSkill && (
                          <button
                            onClick={() => openEditSkill(skill)}
                            className="text-neutral-400 hover:text-neutral-900 transition-colors"
                            aria-label="Editar skill"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => confirmDelete('skill', skill.id, skill.name)}
                          className="text-neutral-400 hover:text-red-600 transition-colors"
                          aria-label="Remover skill"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4.5: IDIOMAS */}
      {activeTab === 'languages' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-neutral-500">Idiomas extraídos do currículo e organizados por fluência (Formato ATS-friendly).</p>
            <button
              onClick={() => alert('Adição em desenvolvimento')}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 rounded hover:bg-neutral-800 transition-colors flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Adicionar Idioma
            </button>
          </div>

          <div className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase font-semibold text-[10px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-4">Idioma</th>
                  <th className="py-2.5 px-4">Fala</th>
                  <th className="py-2.5 px-4">Leitura</th>
                  <th className="py-2.5 px-4">Escrita</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(lake?.profile?.languages || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-neutral-500">Nenhum idioma registrado.</td>
                  </tr>
                ) : (lake?.profile?.languages || []).map((lang: string | { language: string; proficiency: string }, idx: number) => (
                  <tr key={idx} className="hover:bg-neutral-50 transition-colors">
                    {typeof lang === 'string' ? (
                      <td colSpan={4} className="py-3 px-4 font-semibold text-neutral-900">{lang}</td>
                    ) : (
                      <>
                        <td className="py-3 px-4 font-semibold text-neutral-900">{lang.language}</td>
                        <td colSpan={3} className="py-3 px-4 text-neutral-600">{lang.proficiency || '—'}</td>
                      </>
                    )}
                    <td className="py-3 px-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button onClick={() => alert('Edição em desenvolvimento')} className="text-neutral-400 hover:text-blue-600 transition-colors">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => alert('Exclusão em desenvolvimento')} className="text-neutral-400 hover:text-red-600 transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: PROFILE */}
      {activeTab === 'profile' && (
        <div className="bg-white border border-neutral-200 rounded-lg p-6 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <h3 className="text-sm font-semibold text-neutral-900 uppercase tracking-wider">
              Headline, Contato & Certificações
            </h3>
            {onUpdateProfile && !isEditingProfile && (
              <button
                onClick={startEditProfile}
                className="px-3 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 rounded hover:bg-neutral-50 flex items-center gap-1.5 shrink-0"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Editar Perfil & Contato</span>
              </button>
            )}
          </div>

          {isEditingProfile ? (
            <form onSubmit={handleSaveProfile} className="space-y-5 text-xs">
              <div className="space-y-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Headline</label>
                  <input
                    type="text"
                    value={profHeadline}
                    onChange={(e) => setProfHeadline(e.target.value)}
                    placeholder="Ex.: Engenheiro de Qualidade Sênior"
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Sumário Profissional</label>
                  <textarea
                    rows={3}
                    value={profSummary}
                    onChange={(e) => setProfSummary(e.target.value)}
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Localização</label>
                    <input
                      type="text"
                      value={profLocation}
                      onChange={(e) => setProfLocation(e.target.value)}
                      placeholder="Ex.: São Paulo, SP"
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Cargos Alvo (separados por vírgula)</label>
                    <input
                      type="text"
                      value={profTargetRoles}
                      onChange={(e) => setProfTargetRoles(e.target.value)}
                      placeholder="Ex.: Staff QA, QA Manager"
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-100 space-y-3">
                <h4 className="font-semibold text-neutral-800 uppercase tracking-wider">Dados de Contato (usados no CV ATS)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Nome Completo</label>
                    <input
                      type="text"
                      value={profFullName}
                      onChange={(e) => setProfFullName(e.target.value)}
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">E-mail</label>
                    <input
                      type="email"
                      value={profEmail}
                      onChange={(e) => setProfEmail(e.target.value)}
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Telefone</label>
                    <input
                      type="text"
                      value={profPhone}
                      onChange={(e) => setProfPhone(e.target.value)}
                      placeholder="(11) 99999-9999"
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">LinkedIn</label>
                    <input
                      type="text"
                      value={profLinkedin}
                      onChange={(e) => setProfLinkedin(e.target.value)}
                      placeholder="linkedin.com/in/seu-perfil"
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Cidade</label>
                    <input
                      type="text"
                      value={profCity}
                      onChange={(e) => setProfCity(e.target.value)}
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">Estado</label>
                      <input
                        type="text"
                        value={profState}
                        onChange={(e) => setProfState(e.target.value)}
                        placeholder="SP"
                        className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-neutral-700 mb-1">País</label>
                      <input
                        type="text"
                        value={profCountry}
                        onChange={(e) => setProfCountry(e.target.value)}
                        placeholder="Brasil"
                        className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-neutral-700 mb-1">Disponibilidade</label>
                    <input
                      type="text"
                      value={profAvailability}
                      onChange={(e) => setProfAvailability(e.target.value)}
                      placeholder="Ex.: Imediata / Remoto ou Híbrido"
                      className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-100 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-neutral-800 uppercase tracking-wider">Certificações</h4>
                  <button
                    type="button"
                    onClick={() => setProfCertifications([...profCertifications, { name: '', issuer: '', year: '' }])}
                    className="text-xs font-medium text-neutral-700 hover:text-neutral-900 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Adicionar Certificação
                  </button>
                </div>
                {profCertifications.map((cert, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Nome da certificação"
                      value={cert.name}
                      onChange={(e) =>
                        setProfCertifications(profCertifications.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c)))
                      }
                      className="col-span-5 p-1.5 border border-neutral-300 rounded outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Emissor"
                      value={cert.issuer}
                      onChange={(e) =>
                        setProfCertifications(profCertifications.map((c, i) => (i === idx ? { ...c, issuer: e.target.value } : c)))
                      }
                      className="col-span-4 p-1.5 border border-neutral-300 rounded outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Ano"
                      value={cert.year}
                      onChange={(e) =>
                        setProfCertifications(profCertifications.map((c, i) => (i === idx ? { ...c, year: e.target.value } : c)))
                      }
                      className="col-span-2 p-1.5 border border-neutral-300 rounded outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setProfCertifications(profCertifications.filter((_, i) => i !== idx))}
                      className="col-span-1 text-neutral-400 hover:text-red-600 flex justify-center"
                      aria-label="Remover certificação"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setIsEditingProfile(false)}
                  className="px-3 py-1.5 border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-4 py-1.5 bg-neutral-900 text-white rounded font-semibold hover:bg-neutral-800 disabled:opacity-50"
                >
                  {isSavingProfile ? 'Salvando...' : 'Salvar Perfil'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div>
                <p className="text-base font-bold text-neutral-900">{lake?.profile?.headline || 'Perfil não preenchido'}</p>
                <p className="text-xs text-neutral-700 mt-2 leading-relaxed">{lake?.profile?.summary || 'Nenhum sumário adicionado.'}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-neutral-100 text-xs">
                <div>
                  <span className="text-neutral-500 font-medium">Localização:</span>
                  <p className="text-neutral-900 font-semibold mt-0.5">{lake?.profile?.location || 'Não informado'}</p>
                </div>
                <div>
                  <span className="text-neutral-500 font-medium">Cargos Alvo:</span>
                  <p className="text-neutral-900 font-semibold mt-0.5">{(lake?.profile?.targetRoles || []).join(', ')}</p>
                </div>
              </div>

              {lake?.profile?.contact && (
                <div className="pt-4 border-t border-neutral-100">
                  <h4 className="text-xs font-semibold text-neutral-700 uppercase tracking-wider mb-2">Contato</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                    {([
                      ['Nome', lake.profile.contact.fullName],
                      ['E-mail', lake.profile.contact.email],
                      ['Telefone', lake.profile.contact.phone],
                      ['LinkedIn', lake.profile.contact.linkedin],
                      ['Cidade', [lake.profile.contact.city, lake.profile.contact.state, lake.profile.contact.country].filter(Boolean).join(', ')],
                      ['Disponibilidade', lake.profile.contact.availability],
                      ['Habilitação', lake.profile.contact.driverLicense],
                      ['Outros links', (lake.profile.contact.otherLinks || []).join(', ')],
                    ] as Array<[string, string | undefined]>)
                      .filter(([, value]) => value)
                      .map(([label, value]) => (
                        <div key={label}>
                          <span className="text-neutral-500">{label}: </span>
                          <span className="text-neutral-900 font-medium break-all">{value}</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {(lake?.profile?.certifications || []).length > 0 && (
                <div className="pt-4 border-t border-neutral-100">
                  <h4 className="text-xs font-semibold text-neutral-700 uppercase tracking-wider mb-2">Certificações</h4>
                  <div className="space-y-1.5">
                    {(lake.profile.certifications || []).map((cert, idx) => (
                      <div key={idx} className="text-xs flex justify-between">
                        <span className="font-semibold text-neutral-900">
                          {cert.name}{cert.issuer && <span className="font-normal text-neutral-500"> — {cert.issuer}</span>}
                        </span>
                        <span className="font-mono text-neutral-500">{cert.year}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-neutral-100">
                <h4 className="text-xs font-semibold text-neutral-700 uppercase tracking-wider mb-2">Formação Acadêmica</h4>
                <div className="space-y-2">
                  {(lake?.profile?.education || []).map((edu, idx) => (
                    <div key={idx} className="text-xs flex justify-between py-1">
                      <div>
                        <p className="font-semibold text-neutral-900">{edu.degree} — {edu.field}</p>
                        <p className="text-neutral-500">{edu.institution}</p>
                      </div>
                      <span className="font-mono text-neutral-500">{edu.year}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL: ADD EVIDENCE */}
      {isEvidenceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-6 shadow-xl border border-neutral-200 text-xs space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-bold text-neutral-900">Registrar Nova Evidência no Career Lake</h3>
              <button onClick={() => setIsEvidenceModalOpen(false)} className="text-neutral-400 hover:text-neutral-700">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateEvidence} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Afirmação / Entregável *</label>
                <textarea
                  required
                  rows={2}
                  value={newEvStatement}
                  onChange={(e) => setNewEvStatement(e.target.value)}
                  placeholder="Ex: Redução de 55% no tempo de regressão ou Gerenciei portfólio Capex de $45M..."
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Métrica Quantitativa (opcional, mas recomendada)</label>
                <input
                  type="text"
                  value={newEvMetric}
                  onChange={(e) => setNewEvMetric(e.target.value)}
                  placeholder="Ex: 8% economia orçamentária ($3.6M) ou 0.02% taxa de defeitos..."
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Fonte / Origem Comprovatória *</label>
                <input
                  required
                  type="text"
                  value={newEvSource}
                  onChange={(e) => setNewEvSource(e.target.value)}
                  placeholder="Ex: Relatório de Fechamento Contábil, Ata de Reunião com CFO, Laudo ANVISA..."
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Tipo de Evidência</label>
                  <select
                    value={newEvType}
                    onChange={(e) => setNewEvType(e.target.value as any)}
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  >
                    <option value="direct">Direta (Experiência explícita)</option>
                    <option value="transferable">Transferível (Competência aplicável)</option>
                    <option value="derived">Derivada (Inferida com segurança)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Tag de Domínio</label>
                  <input
                    type="text"
                    value={newEvDomain}
                    onChange={(e) => setNewEvDomain(e.target.value)}
                    placeholder="Ex: Cost Control, Formulation..."
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
              </div>

              {lake.experiences.length > 0 && (
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Vincular à Experiência</label>
                  <select
                    value={newEvExpId}
                    onChange={(e) => setNewEvExpId(e.target.value)}
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  >
                    <option value="">Sem vínculo específico</option>
                    {(lake.experiences || []).map((exp) => (
                      <option key={exp.id} value={exp.id}>
                        {exp.company} — {exp.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setIsEvidenceModalOpen(false)}
                  className="px-3 py-1.5 border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-neutral-900 text-white rounded font-semibold hover:bg-neutral-800"
                >
                  Salvar Evidência
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD EXPERIENCE */}
      {isExpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-6 shadow-xl border border-neutral-200 text-xs space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-bold text-neutral-900">Adicionar Experiência Profissional</h3>
              <button onClick={() => setIsExpModalOpen(false)} className="text-neutral-400 hover:text-neutral-700">✕</button>
            </div>

            <form onSubmit={handleCreateExperience} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Empresa *</label>
                  <input
                    required
                    type="text"
                    value={newExpCompany}
                    onChange={(e) => setNewExpCompany(e.target.value)}
                    placeholder="Ex: Petrobras, Natura, Embraer..."
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Cargo *</label>
                  <input
                    required
                    type="text"
                    value={newExpTitle}
                    onChange={(e) => setNewExpTitle(e.target.value)}
                    placeholder="Ex: Gerente de Projetos..."
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Domínio</label>
                  <input
                    type="text"
                    value={newExpDomain}
                    onChange={(e) => setNewExpDomain(e.target.value)}
                    placeholder="Ex: Industrial, R&I, Finanças..."
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Início (AAAA-MM)</label>
                  <input
                    type="text"
                    value={newExpStartDate}
                    onChange={(e) => setNewExpStartDate(e.target.value)}
                    placeholder="2020-03"
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Descrição</label>
                <textarea
                  rows={3}
                  value={newExpDesc}
                  onChange={(e) => setNewExpDesc(e.target.value)}
                  placeholder="Escopo de responsabilidades e escopo gerencial..."
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setIsExpModalOpen(false)}
                  className="px-3 py-1.5 border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-neutral-900 text-white rounded font-semibold hover:bg-neutral-800"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD SKILL */}
      {isSkillModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-sm w-full p-6 shadow-xl border border-neutral-200 text-xs space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-bold text-neutral-900">Adicionar Competência</h3>
              <button onClick={() => setIsSkillModalOpen(false)} className="text-neutral-400 hover:text-neutral-700">✕</button>
            </div>

            <form onSubmit={handleCreateSkill} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Nome da Competência *</label>
                <input
                  required
                  type="text"
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  placeholder="Ex: Gestão de Riscos, SAP PM..."
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Categoria</label>
                <select
                  value={newSkillCategory}
                  onChange={(e) => setNewSkillCategory(e.target.value as any)}
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                >
                  <option value="Functional">Functional</option>
                  <option value="Domain">Domain</option>
                  <option value="Technical">Technical</option>
                  <option value="Leadership">Leadership</option>
                  <option value="Tool">Tool</option>
                  <option value="Language">Language</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Proficiência</label>
                <select
                  value={newSkillProficiency}
                  onChange={(e) => setNewSkillProficiency(e.target.value as any)}
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                >
                  <option value="Fundamental">Fundamental</option>
                  <option value="Competent">Competent</option>
                  <option value="Advanced">Advanced</option>
                  <option value="Expert">Expert</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Anos de Experiência</label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={newSkillYears}
                  onChange={(e) => setNewSkillYears(Number(e.target.value))}
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setIsSkillModalOpen(false)}
                  className="px-3 py-1.5 border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-neutral-900 text-white rounded font-semibold hover:bg-neutral-800"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT PROJECT */}
      {isProjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-6 shadow-xl border border-neutral-200 text-xs space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-neutral-100">
              <h3 className="text-sm font-bold text-neutral-900">
                {editingProjectId ? 'Editar Projeto' : 'Adicionar Projeto ao Career Lake'}
              </h3>
              <button
                onClick={() => {
                  setEditingProjectId(null);
                  setIsProjectModalOpen(false);
                }}
                className="text-neutral-400 hover:text-neutral-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="space-y-3">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Nome do Projeto *</label>
                <input
                  required
                  type="text"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Domínio</label>
                  <input
                    type="text"
                    value={projDomain}
                    onChange={(e) => setProjDomain(e.target.value)}
                    placeholder="Ex.: Engenharia / SaaS"
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Escopo</label>
                  <input
                    type="text"
                    value={projScope}
                    onChange={(e) => setProjScope(e.target.value)}
                    placeholder="Ex.: Global / Multi-squad"
                    className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Descrição *</label>
                <textarea
                  required
                  rows={3}
                  value={projDescription}
                  onChange={(e) => setProjDescription(e.target.value)}
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Tecnologias (separadas por vírgula)</label>
                <input
                  type="text"
                  value={projTechnologies}
                  onChange={(e) => setProjTechnologies(e.target.value)}
                  placeholder="Ex.: TypeScript, Playwright, SQLite"
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Métricas / Impacto (opcional)</label>
                <input
                  type="text"
                  value={projMetrics}
                  onChange={(e) => setProjMetrics(e.target.value)}
                  placeholder="Ex.: Redução de 40% no tempo de release"
                  className="w-full p-2 border border-neutral-300 rounded focus:ring-1 focus:ring-neutral-900 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditingProjectId(null);
                    setIsProjectModalOpen(false);
                  }}
                  className="px-3 py-1.5 border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-neutral-900 text-white rounded font-semibold hover:bg-neutral-800"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
