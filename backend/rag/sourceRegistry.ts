export type SourceRegion = "INDIA" | "INTERNATIONAL";
export type SourceAccessMethod = "OFFICIAL_API" | "RSS_ATOM" | "LICENSED_UPLOAD" | "MANUAL_ONLY";
export type LegalClearanceLevel = "CLEARED" | "PENDING" | "RESTRICTED";

export interface AuthoritativeSource {
  sourceId: string;
  organization: string;
  region: SourceRegion;
  allowedHosts: string[];
  accessMethod: SourceAccessMethod;
  apiEndpoint?: string;
  licensingNote: string;
  legalClearance: LegalClearanceLevel;
  ingestionPermitted: boolean;
  subjectCoverage: string[];
  updateFrequency: string;
  educationalUse: boolean;
  clinicalReferenceUse: boolean;
}

/**
 * Approved Source Registry for NurseAI Knowledge Acquisition (Workstream A1).
 * Only sources with documented open APIs / permitted reuse have `ingestionPermitted: true`.
 * No uncontrolled generic web scraping is permitted.
 */
export const AUTHORITATIVE_SOURCE_REGISTRY: AuthoritativeSource[] = [
  {
    sourceId: "SRC_NCBI_PUBMED",
    organization: "National Library of Medicine (NIH) — PubMed",
    region: "INTERNATIONAL",
    allowedHosts: ["eutils.ncbi.nlm.nih.gov", "pubmed.ncbi.nlm.nih.gov"],
    accessMethod: "OFFICIAL_API",
    apiEndpoint: "https://eutils.ncbi.nlm.nih.gov/entrez/eutils",
    licensingNote:
      "Metadata and abstracts via NCBI E-utilities API (subject to NLM rate limits & attribution; check individual article copyright before full-text reuse).",
    legalClearance: "CLEARED",
    ingestionPermitted: true,
    subjectCoverage: ["Medical-Surgical Nursing", "Pharmacology", "OBG", "Pediatrics", "Psychiatry", "Community Health"],
    updateFrequency: "Daily",
    educationalUse: true,
    clinicalReferenceUse: false, // Abstracts still require human clinical verification before clinical promotion
  },
  {
    sourceId: "SRC_WHO_PUBLIC",
    organization: "World Health Organization (WHO)",
    region: "INTERNATIONAL",
    allowedHosts: ["www.who.int", "iris.who.int"],
    accessMethod: "MANUAL_ONLY",
    licensingNote: "WHO CC BY-NC-SA 3.0 IGO for select publications; verify licence per guideline before indexing.",
    legalClearance: "PENDING",
    ingestionPermitted: false,
    subjectCoverage: ["Community Health Nursing", "Infection Control", "Immunization", "Maternal & Child Health"],
    updateFrequency: "Periodic",
    educationalUse: true,
    clinicalReferenceUse: true,
  },
  {
    sourceId: "SRC_CDC_GUIDELINES",
    organization: "Centers for Disease Control and Prevention (CDC)",
    region: "INTERNATIONAL",
    allowedHosts: ["www.cdc.gov"],
    accessMethod: "MANUAL_ONLY",
    licensingNote: "US federal government works generally public domain; verify third-party media exclusions.",
    legalClearance: "PENDING",
    ingestionPermitted: false,
    subjectCoverage: ["Infection Control", "Immunization", "Epidemiology", "Emergency Preparedness"],
    updateFrequency: "Periodic",
    educationalUse: true,
    clinicalReferenceUse: true,
  },
  {
    sourceId: "SRC_NICE_UK",
    organization: "National Institute for Health and Care Excellence (NICE)",
    region: "INTERNATIONAL",
    allowedHosts: ["www.nice.org.uk"],
    accessMethod: "MANUAL_ONLY",
    licensingNote: "UK Open Government Licence / international reuse restrictions apply — verify before commercial reuse.",
    legalClearance: "RESTRICTED",
    ingestionPermitted: false,
    subjectCoverage: ["Clinical Guidelines", "Medical-Surgical Nursing", "Pharmacology"],
    updateFrequency: "Periodic",
    educationalUse: true,
    clinicalReferenceUse: true,
  },
  {
    sourceId: "SRC_INC_INDIA",
    organization: "Indian Nursing Council (INC)",
    region: "INDIA",
    allowedHosts: ["www.indiannursingcouncil.org"],
    accessMethod: "MANUAL_ONLY",
    licensingNote: "Official Indian nursing syllabus/regulatory body; no open ingestion API confirmed — manual licensed upload only.",
    legalClearance: "PENDING",
    ingestionPermitted: false,
    subjectCoverage: ["BSc Nursing Syllabus", "Nursing Foundations", "Ethics", "Administration"],
    updateFrequency: "Annual / Periodic",
    educationalUse: true,
    clinicalReferenceUse: true,
  },
  {
    sourceId: "SRC_MOHFW_INDIA",
    organization: "Ministry of Health and Family Welfare (MoHFW), India",
    region: "INDIA",
    allowedHosts: ["www.mohfw.gov.in", "nhm.gov.in"],
    accessMethod: "MANUAL_ONLY",
    licensingNote: "Government of India health publications; verify attribution & Open Data policy per PDF before indexing.",
    legalClearance: "PENDING",
    ingestionPermitted: false,
    subjectCoverage: ["National Health Programmes", "Community Health Nursing", "Immunization", "Maternal Health"],
    updateFrequency: "Periodic",
    educationalUse: true,
    clinicalReferenceUse: true,
  },
  {
    sourceId: "SRC_AIIMS_INDIA",
    organization: "AIIMS New Delhi & Government Medical Institutions",
    region: "INDIA",
    allowedHosts: ["www.aiims.edu", "www.aiimsexams.ac.in"],
    accessMethod: "MANUAL_ONLY",
    licensingNote: "Exam notifications and institutional guidelines; no automated crawling permitted.",
    legalClearance: "RESTRICTED",
    ingestionPermitted: false,
    subjectCoverage: ["NORCET Pattern", "Clinical Protocols"],
    updateFrequency: "Per Exam Cycle / Periodic",
    educationalUse: true,
    clinicalReferenceUse: false,
  },
];

export function getSourceById(sourceId: string): AuthoritativeSource | undefined {
  return AUTHORITATIVE_SOURCE_REGISTRY.find((s) => s.sourceId === sourceId);
}

export function getAutomatedIngestibleSources(): AuthoritativeSource[] {
  return AUTHORITATIVE_SOURCE_REGISTRY.filter((s) => s.ingestionPermitted);
}
