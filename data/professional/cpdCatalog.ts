/**
 * M9 — Working Nurse Professional Development & Educational Reference Catalog
 *
 * Governance invariants:
 * - Strictly educational reference & CPD planning metadata.
 * - Distinct from patient-specific clinical advice or institutional protocols.
 * - Every clinical module remains `REVIEW_REQUIRED` until approved by a
 *   qualified human clinical reviewer under the M3 governance workflow.
 * - Do NOT invent regulatory renewal hours or statutory requirements.
 */

export interface ProfessionalModule {
  id: string;
  title: string;
  category:
    | "CLINICAL_REFRESHER"
    | "PROCEDURE_EDUCATION"
    | "PATIENT_SAFETY"
    | "DOCUMENTATION"
    | "INFECTION_PREVENTION"
    | "CAREER_DEVELOPMENT";
  audience: "WORKING_NURSE" | "STUDENT_AND_WORKING";
  summary: string;
  estimatedMinutes: number;
  sourceReference: string;
  verificationStatus: "REVIEW_REQUIRED" | "HUMAN_VERIFIED" | "PUBLISHED";
  published: boolean;
  disclaimer: string;
}

const STANDARD_EDUCATIONAL_DISCLAIMER =
  "Educational refresher only — not a substitute for clinical judgement, current prescriber orders, or institutional protocols.";

export const WORKING_NURSE_MODULES: readonly ProfessionalModule[] = [
  {
    id: "cpd_sbar_handover",
    title: "Structured Clinical Handover (SBAR)",
    category: "DOCUMENTATION",
    audience: "STUDENT_AND_WORKING",
    summary:
      "Situation, Background, Assessment, and Recommendation framework for clear interprofessional nursing handovers.",
    estimatedMinutes: 15,
    sourceReference: "WHO Patient Safety Curriculum Guide; NurseAI PHASE_F_SBAR_EDUCATION_SPEC.md",
    verificationStatus: "REVIEW_REQUIRED",
    published: false,
    disclaimer: STANDARD_EDUCATIONAL_DISCLAIMER,
  },
  {
    id: "cpd_infection_prevention",
    title: "Standard Precautions & Hand Hygiene Moments",
    category: "INFECTION_PREVENTION",
    audience: "STUDENT_AND_WORKING",
    summary:
      "Refresher on the WHO 5 Moments for Hand Hygiene, PPE donning/doffing sequence, and biomedical waste segregation principles.",
    estimatedMinutes: 20,
    sourceReference: "WHO Guidelines on Hand Hygiene in Health Care; NCDC India IPC Guidance",
    verificationStatus: "REVIEW_REQUIRED",
    published: false,
    disclaimer: STANDARD_EDUCATIONAL_DISCLAIMER,
  },
  {
    id: "cpd_medication_safety",
    title: "Medication Administration Safety & High-Alert Checks",
    category: "PATIENT_SAFETY",
    audience: "WORKING_NURSE",
    summary:
      "Independent double-check workflow, rights of medication administration, and error-prevention habits.",
    estimatedMinutes: 20,
    sourceReference: "WHO Medication Without Harm Framework; Standard Nursing Pharmacology Texts",
    verificationStatus: "REVIEW_REQUIRED",
    published: false,
    disclaimer: STANDARD_EDUCATIONAL_DISCLAIMER,
  },
  {
    id: "cpd_iv_care_refresher",
    title: "Peripheral IV Cannulation & Phlebitis Surveillance",
    category: "PROCEDURE_EDUCATION",
    audience: "WORKING_NURSE",
    summary:
      "Site selection, aseptic insertion principles, VIP score monitoring, and safe escalation of complications.",
    estimatedMinutes: 25,
    sourceReference: "INS Infusion Therapy Standards of Practice (verify latest institutional edition)",
    verificationStatus: "REVIEW_REQUIRED",
    published: false,
    disclaimer: STANDARD_EDUCATIONAL_DISCLAIMER,
  },
  {
    id: "cpd_nursing_documentation",
    title: "Legal & Accurate Nursing Documentation Standards",
    category: "DOCUMENTATION",
    audience: "WORKING_NURSE",
    summary:
      "Objective charting, late-entry etiquette, escalation documentation, and avoiding ambiguous abbreviations.",
    estimatedMinutes: 15,
    sourceReference: "Indian Nursing Council Code of Ethics & Professional Conduct (verify current revision)",
    verificationStatus: "REVIEW_REQUIRED",
    published: false,
    disclaimer: STANDARD_EDUCATIONAL_DISCLAIMER,
  },
  {
    id: "cpd_career_pathway_india",
    title: "Nursing Career Pathways & Continuing Learning Plan",
    category: "CAREER_DEVELOPMENT",
    audience: "WORKING_NURSE",
    summary:
      "Overview of bedside specialization, educator, nurse manager, and competitive exam preparation pathways in India.",
    estimatedMinutes: 15,
    sourceReference: "NurseAI Career Education Overview (verify state nursing council requirements directly)",
    verificationStatus: "REVIEW_REQUIRED",
    published: false,
    disclaimer:
      "General career education overview. Verify official statutory renewal/CNE requirements directly with the Indian Nursing Council or relevant State Nursing Council.",
  },
];

export function listProfessionalModulesByCategory(
  category?: ProfessionalModule["category"]
): readonly ProfessionalModule[] {
  if (!category) return WORKING_NURSE_MODULES;
  return WORKING_NURSE_MODULES.filter((m) => m.category === category);
}
