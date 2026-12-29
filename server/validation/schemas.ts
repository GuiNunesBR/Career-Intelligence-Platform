import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().email('Valid email address required'),
  password: z.string().min(1, 'Password is required'),
});

export const RegisterSchema = z.object({
  email: z.string().email('Invalid email address'),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  password: z.string().min(10, 'Password must be at least 10 characters'),
  role: z.string().optional(),
});

export const ContactInfoSchema = z.object({
  fullName: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  linkedin: z.string().optional(),
  otherLinks: z.array(z.string()).optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  availability: z.string().optional(),
  driverLicense: z.string().optional(),
});

export const CertificationSchema = z.object({
  name: z.string().min(1),
  issuer: z.string().default(''),
  year: z.string().default(''),
});

export const CareerProfileUpdateSchema = z.object({
  headline: z.string().optional(),
  summary: z.string().optional(),
  location: z.string().optional(),
  targetRoles: z.array(z.string()).optional(),
  targetIndustries: z.array(z.string()).optional(),
  languages: z.array(z.object({
    language: z.string(),
    proficiency: z.string(),
  })).optional(),
  education: z.array(z.object({
    degree: z.string(),
    institution: z.string(),
    year: z.string(),
    field: z.string(),
  })).optional(),
  contact: ContactInfoSchema.optional(),
  certifications: z.array(CertificationSchema).optional(),
});

// Unknown fields stay empty: the Lake must never be filled with placeholder values
export const ExperienceCreateSchema = z.object({
  company: z.string().min(1, 'Company is required'),
  title: z.string().min(1, 'Title is required'),
  startDate: z.string().default(''),
  endDate: z.string().optional(),
  isCurrent: z.boolean().optional(),
  employmentType: z.enum(['full-time', 'part-time', 'contract', 'freelance']).default('full-time'),
  domain: z.string().default(''),
  location: z.string().default(''),
  description: z.string().default(''),
});

export const ExperienceUpdateSchema = z.object({
  company: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  startDate: z.string().optional(),
  endDate: z.string().nullable().optional(),
  isCurrent: z.boolean().optional(),
  employmentType: z.enum(['full-time', 'part-time', 'contract', 'freelance']).optional(),
  domain: z.string().optional(),
  location: z.string().optional(),
  description: z.string().optional(),
});

export const ProjectCreateSchema = z.object({
  experienceId: z.string().optional(),
  name: z.string().min(1, 'Project name is required'),
  description: z.string().min(1, 'Description is required'),
  domain: z.string().min(1, 'Domain is required'),
  scope: z.string().min(1, 'Scope is required'),
  technologies: z.array(z.string()).min(1, 'At least one technology is required'),
  metrics: z.string().optional(),
});

export const ProjectUpdateSchema = z.object({
  experienceId: z.string().nullable().optional(),
  name: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  domain: z.string().optional(),
  scope: z.string().optional(),
  technologies: z.array(z.string()).optional(),
  metrics: z.string().nullable().optional(),
});

export const SkillCreateSchema = z.object({
  name: z.string().min(1, 'Skill name is required'),
  category: z.enum(['Functional', 'Domain', 'Technical', 'Leadership', 'Tool', 'Soft', 'Language']),
  proficiency: z.enum(['Fundamental', 'Competent', 'Advanced', 'Expert']),
  yearsExperience: z.number().nonnegative().default(0),
});

export const SkillUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  category: z.enum(['Functional', 'Domain', 'Technical', 'Leadership', 'Tool', 'Soft', 'Language']).optional(),
  proficiency: z.enum(['Fundamental', 'Competent', 'Advanced', 'Expert']).optional(),
  yearsExperience: z.number().nonnegative().optional(),
});

export const EvidenceCreateSchema = z.object({
  experienceId: z.string().optional(),
  projectId: z.string().optional(),
  type: z.enum(['direct', 'derived', 'transferable']),
  statement: z.string().min(5, 'Statement must be descriptive'),
  // Not every achievement has a number: requiring one would push users to invent it
  metric: z.string().optional(),
  source: z.string().min(1, 'Source document or context is required'),
  confidence: z.enum(['high', 'medium', 'low']),
  domainTag: z.string().optional(),
  tools: z.array(z.string()).optional(),
});

export const EvidenceUpdateSchema = z.object({
  experienceId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  type: z.enum(['direct', 'derived', 'transferable']).optional(),
  statement: z.string().min(5).optional(),
  metric: z.string().nullable().optional(),
  source: z.string().min(1).optional(),
  confidence: z.enum(['high', 'medium', 'low']).optional(),
  domainTag: z.string().nullable().optional(),
  tools: z.array(z.string()).nullable().optional(),
});

// Plans are bounded and cleaned by sanitizePlan (server/services/job-search.service.ts)
const SearchPlanBody = z.object({ terms: z.array(z.string()).min(1, 'Informe pelo menos um termo de busca.') }).passthrough();

export const SearchPromptSchema = z.object({
  prompt: z.string().trim().min(5, 'Descreva a busca.').max(4000),
});

export const SearchRunSchema = z.object({
  plan: SearchPlanBody,
  prompt: z.string().max(4000).optional(),
});

export const SearchAgentCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  prompt: z.string().max(4000).optional(),
  plan: SearchPlanBody,
  frequency: z.enum(['manual', '1h', '3h', 'daily']).default('manual'),
});

export const JobParseSchema = z.object({
  text: z.string().min(10, 'Job description text must be at least 10 characters'),
});

export const JobCreateSchema = z.object({
  id: z.string().optional(),
  company: z.string().min(1, 'Company is required'),
  title: z.string().min(1, 'Title is required'),
  location: z.string().min(1, 'Location is required'),
  seniority: z.string().min(1, 'Seniority is required'),
  employmentType: z.string().min(1, 'Employment type is required'),
  description: z.string().min(1, 'Description is required'),
  requirements: z.array(z.object({
    requirementId: z.string(),
    category: z.string(),
    description: z.string(),
    importance: z.enum(['critical', 'high', 'medium', 'nice_to_have']),
    evidenceRequired: z.string(),
  })),
  rawText: z.string().optional(),
});

export const FitAnalysisRequestSchema = z.object({
  jobId: z.string().min(1, 'Job ID is required'),
});

export const TailorCVRequestSchema = z.object({
  jobId: z.string().min(1, 'Job ID is required'),
  mode: z.enum(['conservative', 'balanced', 'aggressive']),
  language: z.enum(['pt-br', 'en', 'es']).optional(),
});

export const CoverLetterRequestSchema = z.object({
  jobId: z.string().min(1, 'Job ID is required'),
});

export const ApplicationCreateSchema = z.object({
  jobId: z.string().min(1, 'Job ID is required'),
  company: z.string().min(1, 'Company is required'),
  title: z.string().min(1, 'Job title is required'),
  status: z.enum([
    'saved',
    'analyzing',
    'ready_to_apply',
    'applied',
    'recruiter_contact',
    'interview',
    'technical_stage',
    'final_stage',
    'offer',
    'rejected',
  ]).default('saved'),
  notes: z.string().optional(),
  targetSalary: z.string().optional(),
  matchScore: z.number().min(0).max(100).optional(),
});

export const ApplicationStatusUpdateSchema = z.object({
  status: z.enum([
    'saved',
    'analyzing',
    'ready_to_apply',
    'applied',
    'recruiter_contact',
    'interview',
    'technical_stage',
    'final_stage',
    'offer',
    'rejected',
  ]),
});

export const BackgroundJobEnqueueSchema = z.object({
  jobType: z.enum([
    'nightly_analysis',
    'batch_job_refresh',
    'document_parse',
    'fit_recalculation',
    'evidence_audit',
    'scheduled_tailor',
    'job_search_agent',
  ]),
  payload: z.record(z.string(), z.any()).optional(),
  scheduledAt: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export const UserAutomationCreateSchema = z.object({
  type: z.enum([
    'career_analysis',
    'nightly_fit_analysis',
    'evidence_audit',
    'batch_job_refresh',
  ]),
  enabled: z.boolean().default(true),
  schedule: z.object({
    frequency: z.enum(['daily', 'weekly']),
    time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid time format HH:mm'),
    dayOfWeek: z.number().min(0).max(6).optional(),
    timezone: z.string().min(1).default('America/Sao_Paulo'),
  }),
});

export const UserAutomationUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  schedule: z
    .object({
      frequency: z.enum(['daily', 'weekly']).optional(),
      time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid time format HH:mm').optional(),
      dayOfWeek: z.number().min(0).max(6).optional(),
      timezone: z.string().min(1).optional(),
    })
    .optional(),
});
