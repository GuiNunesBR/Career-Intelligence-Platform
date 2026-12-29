# AI Output Validation & Grounding

## Current Implementation
All structured LLM calls go through `callGeminiJSON` (`server/ai-provider.ts`) using `@google/genai` with a primary model (`GEMINI_MODEL`) and fallback model (`GEMINI_FALLBACK_MODEL`), request timeouts, and bounded retries. There are no heuristic or fabricated fallbacks: when the model is unavailable or returns invalid output, an `AIError` (`503`) is thrown.

### Verification Pipeline
```text
Gemini API (Primary -> Fallback on timeout/5xx/429)
             |
             v
JSON Extraction & Strict Zod Schema Validation
             |
             v
Code-Side Evidence & Ownership Grounding
(cv-grounding.service.ts / analysis.service.ts)
             |
             v
Deterministic Scoring (src/shared/fitScore.ts)
             |
             v
Persist to SQLite Repository
```

## AI Output Schemas (`server/validation/ai_schemas.ts`)
- `JobParsingAIOutputSchema`: Validates structured titles, companies, locations, seniority, employment type, and categorized requirements.
- `FitAnalysisAIOutputSchema`: Enforces bounded dimensions (`0–100` or `null` when not applicable) and structured evidence matrix items.
- `TailoringCVAIOutputSchema`: Validates tailored CV structure, mode, selected items, and audit notes.
- `CoverLetterAIOutputSchema`: Validates recipient, subject, body, and grounded fact citations.

## Anti-Hallucination & Grounding Controls
1. **Evidence & Experience Ownership**: Every `experienceId`, `projectId`, `skill`, and `evidenceId` referenced by the model is checked against the authenticated user's Career Lake. Foreign or unknown IDs are dropped; if all proposed experiences are invalid, generation fails with `422 AI_OUTPUT_INVALID`.
2. **Numeric Claim Verification (`server/services/cv-grounding.service.ts`)**: Every bullet must cite evidence belonging to its experience, and every number in bullets, headline, summary, and project outcomes must appear in the cited sources (or derived years of experience). One retry with violation feedback is attempted before dropping remaining ungrounded content.
3. **Deterministic Fit Scoring (`src/shared/fitScore.ts`)**: Overall and per-dimension fit scores are computed deterministically from the evidence matrix rather than trusting raw LLM scores.
4. **Prompt Injection Boundary**: Untrusted inputs (job descriptions, uploaded CVs) are delimited and explicitly treated as data, never instructions.
5. **Job Scoping**: Analysis and tailoring verify `job.userId === req.user.id` before running or saving.
