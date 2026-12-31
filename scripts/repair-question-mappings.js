/**
 * Deterministic repair script for orphaned topicId and conceptId references
 * in data/practice/questions.json.
 *
 * Rules:
 * - Preserves 100% of id, questionText, options, correctOptionIndex,
 *   explanation, mode, and meta for every question.
 * - Prefers valid topics within each question's existing subjectId.
 * - Only reclassifies subjectId when the question is clearly misclassified
 *   and another taxonomy subject provides an exact topic match (explicitly
 *   documented in QUESTION_MAPPING_AUDIT.json).
 * - Selects concept_<newTopicId>_nursing_management for action/intervention/
 *   positioning/priority/teaching stems, otherwise concept_<newTopicId>_definition.
 * - Emits data/practice/QUESTION_MAPPING_AUDIT.json with one record per repair.
 *
 * Usage:
 *   node scripts/repair-question-mappings.js
 */
const fs = require("fs");
const path = require("path");

const SUBJECTS_PATH = path.resolve("data/knowledge/subjects.json");
const TOPICS_PATH = path.resolve("data/knowledge/topics.json");
const CONCEPTS_PATH = path.resolve("data/knowledge/concepts.json");
const QUESTIONS_PATH = path.resolve("data/practice/questions.json");
const AUDIT_PATH = path.resolve("data/practice/QUESTION_MAPPING_AUDIT.json");

/**
 * Per-question overrides for cases where the old topicId bucket contains
 * questions belonging to distinct valid topics.
 */
const QUESTION_OVERRIDES = {
  // Community Health Nursing
  pq_05_community_pdf_3: {
    subjectId: "subj_community_health_nursing",
    topicId: "topic_community_health_nursing_national_programs",
    reason: "Mission Indradhanush is a national immunization program; mapped to national_programs within Community Health Nursing.",
  },

  // Fundamentals of Nursing — assessment split
  pq_02_fundamentals_pdf_32: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_vital_signs",
    reason: "Distal pulse assessment in shock is a core vital signs assessment; mapped to vital_signs within Fundamentals of Nursing.",
  },

  // Fundamentals of Nursing — lab_values (normal potassium + electrolyte imbalances)
  pq_02_fundamentals_pdf_20: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_vital_signs",
    reason: "Normal adult serum potassium reference value aligns with baseline physiological monitoring; mapped to vital_signs within Fundamentals of Nursing.",
  },
  pq_02_fundamentals_pdf_60: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Electrolyte imbalance (tetany) recognition prevents acute patient harm; mapped to patient_safety within Fundamentals of Nursing.",
  },
  pq_02_fundamentals_pdf_71: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Recognizing hypokalemia clinical findings supports patient safety monitoring; mapped to patient_safety within Fundamentals of Nursing.",
  },
  pq_02_fundamentals_pdf_72: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Recognizing hypocalcemia clinical findings supports patient safety monitoring; mapped to patient_safety within Fundamentals of Nursing.",
  },
  pq_02_fundamentals_pdf_73: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Recognizing hypomagnesemia clinical findings supports patient safety monitoring; mapped to patient_safety within Fundamentals of Nursing.",
  },

  // Fundamentals of Nursing — non-clinical computer output device
  pq_02_fundamentals_pdf_28: {
    subjectId: "subj_general_aptitude",
    topicId: "topic_general_aptitude_gk",
    reason: "Reclassified subject: basic computer hardware output device is general knowledge, not nursing fundamentals; mapped to gk within General Aptitude.",
  },

  // Medical-Surgical Nursing — infectious split by body system
  pq_01_medicalsurgical_pdf_9: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_gi",
    reason: "Enteric (typhoid) fever diagnostic testing affects the GI system; mapped to gi within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_17: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_neurology",
    reason: "CSF analysis in tuberculous meningitis is a neurologic diagnostic; mapped to neurology within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_28: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_neurology",
    reason: "Tetanus ('lock jaw') causes neuromuscular spasm; mapped to neurology within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_52: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Primary cause of mortality in HIV/AIDS (opportunistic infection/acute deterioration); mapped to emergency within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_53: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "Primary cause of mortality in pulmonary tuberculosis; mapped to respiratory within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_54: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Primary cause of mortality in severe malaria (acute systemic complication); mapped to emergency within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_55: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Primary cause of mortality in dengue fever (hemorrhagic shock); mapped to emergency within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_56: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_gi",
    reason: "Primary cause of mortality in typhoid fever (intestinal perforation); mapped to gi within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_57: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "Primary cause of mortality in diphtheria (airway obstruction/myocarditis); mapped to respiratory within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_58: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_neurology",
    reason: "Primary cause of mortality in tetanus (laryngospasm/neuromuscular failure); mapped to neurology within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_59: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_neurology",
    reason: "Primary cause of mortality in rabies (encephalitis/respiratory failure); mapped to neurology within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_109: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "Anti-tubercular drug (rifampicin) side effect tied to TB management; mapped to respiratory within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_132: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "Primary cause of mortality in measles (pneumonia); mapped to respiratory within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_165: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "Most common organism in hospital-acquired pneumonia; mapped to respiratory within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_170: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_gi",
    reason: "Most common cause of adult diarrhea (ETEC E. coli); mapped to gi within Medical-Surgical Nursing.",
  },

  // Medical-Surgical Nursing — pharma split by drug/system
  pq_01_medicalsurgical_pdf_10: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_cardiovascular",
    reason: "Electrolyte monitoring for digoxin toxicity relates to cardiac glycoside management; mapped to cardiovascular within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_14: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_renal",
    reason: "Emergency hyperkalemia medication management is renal/electrolyte care; mapped to renal within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_19: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_cardiovascular",
    reason: "Sublingual nitroglycerin for chest pain is cardiovascular care; mapped to cardiovascular within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_21: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_endocrine",
    reason: "Intermediate-acting (NPH) basal insulin is endocrine management; mapped to endocrine within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_22: {
    subjectId: "subj_pharmacology",
    topicId: "topic_pharmacology_antidotes",
    reason: "Reclassified subject: heparin overdose antidote (protamine sulfate) directly matches Pharmacology > antidotes.",
  },
  pq_01_medicalsurgical_pdf_27: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "Anti-tubercular medication (rifampicin) side effect tied to TB management; mapped to respiratory within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_70: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_cardiovascular",
    reason: "Heparin therapy monitoring (aPTT) prevents thromboembolic/bleeding complications; mapped to cardiovascular within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_71: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_endocrine",
    reason: "High-dose corticosteroid monitoring relates to endocrine/adrenal suppression; mapped to endocrine within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_152: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_endocrine",
    reason: "Glucocorticoid therapy indications belong to endocrine pharmacology management; mapped to endocrine within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_160: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "Anti-TB drug (streptomycin) contraindicated in pregnancy relates to TB management; mapped to respiratory within Medical-Surgical Nursing.",
  },

  // Medical-Surgical Nursing — toxicology: drug overdose mortality stays in emergency
  pq_01_medicalsurgical_pdf_63: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Most common cause of death in acute drug overdose; mapped to emergency within Medical-Surgical Nursing.",
  },

  // Medical-Surgical Nursing — surgical split
  pq_01_medicalsurgical_pdf_77: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_oncology",
    reason: "Post-operative mastectomy care is oncology surgical nursing; mapped to oncology within Medical-Surgical Nursing.",
  },
  pq_01_medicalsurgical_pdf_110: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Burn depth staging (bone visualization) is emergency burn care; mapped to emergency within Medical-Surgical Nursing.",
  },

  // OBG — postpartum split
  pq_03_obg_pdf_12: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_complications",
    reason: "Secondary postpartum hemorrhage (PPH) time frame is an obstetric complication; mapped to complications within OBG.",
  },
  pq_03_obg_pdf_34: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_newborn_care",
    reason: "Lactation safety with maternal radioactive iodine I-131 protects the breastfed newborn; mapped to newborn_care within OBG.",
  },

  // Pediatric Nursing — infectious split
  pq_04_pediatric_pdf_17: {
    subjectId: "subj_pediatric_nursing",
    topicId: "topic_pediatric_nursing_diseases",
    reason: "Most common cause of death in pertussis is a pediatric infectious disease topic; mapped to diseases within Pediatric Nursing.",
  },
  pq_04_pediatric_pdf_26: {
    subjectId: "subj_pediatric_nursing",
    topicId: "topic_pediatric_nursing_diseases",
    reason: "Most common cause of meningitis in children is a pediatric disease topic; mapped to diseases within Pediatric Nursing.",
  },
};

/**
 * Rule table mapping orphaned topicIds to valid taxonomy targets.
 */
const TOPIC_MAP = {
  // Community Health Nursing
  topic_community_health_nursing_immunization: {
    subjectId: "subj_community_health_nursing",
    topicId: "topic_community_health_nursing_prevention",
    reason: "Immunization and cold-chain handling are primary prevention measures within Community Health Nursing.",
  },
  topic_community_health_nursing_infection_control: {
    subjectId: "subj_community_health_nursing",
    topicId: "topic_community_health_nursing_prevention",
    reason: "Needle-stick injury post-exposure protocol is disease prevention within Community Health Nursing.",
  },

  // Fundamentals of Nursing
  topic_fundamentals_of_nursing_administration: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_communication",
    reason: "Medical record maintenance is core nursing documentation/communication within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_anatomy: {
    subjectId: "subj_anatomy",
    topicId: "topic_anatomy_cvs",
    reason: "Reclassified subject: venous blood flow sequence from external jugular vein to heart directly matches Anatomy > cvs.",
  },
  topic_fundamentals_of_nursing_assessment: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Bedside physical/sensory assessment techniques (tuning fork, whisper test) map to nursing_procedures within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_bandaging: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Joint bandaging technique is a core nursing procedure within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_bmw: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_infection_control",
    reason: "Color-coded biomedical waste segregation is infection control within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_catheterization: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Foley catheter balloon inflation and sizing are core nursing procedures within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_cpr: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_cpr_bls",
    reason: "Orphaned slug alias for CPR/BLS; mapped directly to cpr_bls within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_drug_administration: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Safe medication site selection (nitroglycerin patch) maps to patient_safety within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_fluid_and_electrolytes: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_vital_signs",
    reason: "ABG acid-base interpretation supports acute physiological assessment; mapped to vital_signs within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_hemodynamic: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_vital_signs",
    reason: "Central venous pressure (CVP) hemodynamic assessment maps to vital_signs within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_hygiene: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_infection_control",
    reason: "Female perineal cleaning/hygiene prevents ascending infection; mapped to infection_control within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_im_injection: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Intramuscular injection site selection is a core nursing procedure within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_iv_fluids: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "IV fluid tonicity selection is a core nursing procedure within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_iv_therapy: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "IV therapy fluid overload/complication recognition maps to patient_safety within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_medication_admin: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Safe IV medication administration practice maps to patient_safety within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_mobility: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Crutch fitting prevents nerve injury and falls; mapped to patient_safety within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_nutrition: {
    subjectId: "subj_nutrition",
    topicId: "topic_nutrition_deficiency",
    reason: "Reclassified subject: vitamin deficiency manifestations directly match Nutrition > deficiency.",
  },
  topic_fundamentals_of_nursing_ot: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Scrub nurse operating theater role maps to nursing_procedures within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_oxygen_therapy: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Oxygen delivery device (Venturi mask) operation maps to nursing_procedures within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_pharma: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Medication contraindications and adverse reaction safety map to patient_safety within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_poisoning: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Gastric lavage contraindications in poisoning are patient safety rules within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_preop: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_patient_safety",
    reason: "Pre-operative nail paint and jewelry removal prevent monitoring/burn hazards; mapped to patient_safety within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_procedures: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Orphaned slug alias for nursing procedures; mapped directly to nursing_procedures within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_statistics: {
    subjectId: "subj_nursing_management",
    topicId: "topic_nursing_management_statistics",
    reason: "Reclassified subject: measures of statistical dispersion directly match Nursing Management > statistics.",
  },
  topic_fundamentals_of_nursing_sutures: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_nursing_procedures",
    reason: "Surgical suture material classification maps to nursing_procedures within Fundamentals of Nursing.",
  },
  topic_fundamentals_of_nursing_wound_care: {
    subjectId: "subj_fundamentals_of_nursing",
    topicId: "topic_fundamentals_of_nursing_infection_control",
    reason: "Aseptic surgical wound cleaning direction prevents contamination; mapped to infection_control within Fundamentals of Nursing.",
  },

  // General Aptitude
  topic_general_aptitude_international: {
    subjectId: "subj_general_aptitude",
    topicId: "topic_general_aptitude_gk",
    reason: "International organization membership (G-20) maps to gk within General Aptitude.",
  },
  topic_general_aptitude_sociology: {
    subjectId: "subj_general_aptitude",
    topicId: "topic_general_aptitude_gk",
    reason: "Foundational sociology knowledge ('father of sociology') maps to gk within General Aptitude.",
  },

  // Medical-Surgical Nursing
  topic_medical_surgical_nursing_anesthesia: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Anesthesia-related mortality/acute complication maps to emergency within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_burns: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Acute burn resuscitation (Parkland formula, TBSA shock, mortality) maps to emergency within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_cardiology: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_cardiovascular",
    reason: "Orphaned slug alias for cardiovascular; mapped directly to cardiovascular within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_dermatology: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "No dermatology topic exists in Medical-Surgical Nursing; mapped to emergency (acute infectious skin presentations) within same subject to preserve subjectId.",
  },
  topic_medical_surgical_nursing_fluids: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_renal",
    reason: "Hypovolemia and fluid balance management map to renal within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_hematology: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_oncology",
    reason: "Hematologic anemia assessment pairs closest with oncology/hematology care within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_immunization: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_respiratory",
    reason: "COVID-19 vaccine (Covaxin) targets respiratory viral disease; mapped to respiratory within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_musculoskeletal: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Acute knee swelling/pain presentation maps to emergency assessment within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_neuro: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_neurology",
    reason: "Orphaned slug alias for neurology; mapped directly to neurology within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_nutrition: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_gi",
    reason: "Starvation mortality and nutritional metabolism map closest to gi within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_ophthalmology: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_neurology",
    reason: "Intraocular pressure assessment (cranial/sensory neuro-ophthalmic link) maps to neurology within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_procedures: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_oncology",
    reason: "Bone marrow aspiration site is a core hematology/oncology procedure; mapped to oncology within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_surgical: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Surgical mortality and acute perioperative complication map to emergency within Medical-Surgical Nursing.",
  },
  topic_medical_surgical_nursing_toxicology: {
    subjectId: "subj_pharmacology",
    topicId: "topic_pharmacology_antidotes",
    reason: "Reclassified subject: poisoning/overdose antidote questions directly match Pharmacology > antidotes.",
  },
  topic_medical_surgical_nursing_trauma: {
    subjectId: "subj_medical_surgical_nursing",
    topicId: "topic_medical_surgical_nursing_emergency",
    reason: "Acute trauma priority management and mortality map directly to emergency within Medical-Surgical Nursing.",
  },

  // Obstetrics & Gynaecology
  topic_obstetrics_gynaecology_assessment: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_antenatal",
    reason: "GTPAL obstetric history scoring is antenatal assessment; mapped to antenatal within OBG.",
  },
  topic_obstetrics_gynaecology_disorders: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_complications",
    reason: "Reproductive developmental disorder (intersex) maps to complications within OBG.",
  },
  topic_obstetrics_gynaecology_emergency: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_complications",
    reason: "Severe preeclampsia magnesium sulfate/labetalol management maps to complications within OBG.",
  },
  topic_obstetrics_gynaecology_labor: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_labour",
    reason: "Spelling variant alias (labor → labour); mapped directly to labour within OBG.",
  },
  topic_obstetrics_gynaecology_neonatal: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_newborn_care",
    reason: "Infant TEF positioning is newborn care; mapped to newborn_care within OBG.",
  },
  topic_obstetrics_gynaecology_physiology: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_labour",
    reason: "Oxytocin primary action (uterine contraction/let-down) maps to labour within OBG.",
  },
  topic_obstetrics_gynaecology_postnatal: {
    subjectId: "subj_obstetrics_gynaecology",
    topicId: "topic_obstetrics_gynaecology_newborn_care",
    reason: "Newborn breastfeeding frequency education maps to newborn_care within OBG.",
  },

  // Pediatric Nursing
  topic_pediatric_nursing_gi: {
    subjectId: "subj_pediatric_nursing",
    topicId: "topic_pediatric_nursing_diseases",
    reason: "Pediatric diarrhea and dehydration prevention map to diseases within Pediatric Nursing.",
  },
  topic_pediatric_nursing_growth: {
    subjectId: "subj_pediatric_nursing",
    topicId: "topic_pediatric_nursing_growth_development",
    reason: "Orphaned slug alias for growth_development; mapped directly to growth_development within Pediatric Nursing.",
  },
  topic_pediatric_nursing_neuro: {
    subjectId: "subj_pediatric_nursing",
    topicId: "topic_pediatric_nursing_neonatal",
    reason: "Early clinical manifestation of neonatal meningitis maps to neonatal within Pediatric Nursing.",
  },
  topic_pediatric_nursing_procedures: {
    subjectId: "subj_pediatric_nursing",
    topicId: "topic_pediatric_nursing_neonatal",
    reason: "Pediatric airway suction catheter sizing maps closest to neonatal/acute care within Pediatric Nursing.",
  },
  topic_pediatric_nursing_respiratory: {
    subjectId: "subj_pediatric_nursing",
    topicId: "topic_pediatric_nursing_diseases",
    reason: "Most common cause of pediatric pneumonia maps to diseases within Pediatric Nursing.",
  },

  // Psychiatric Nursing
  topic_psychiatric_nursing_cognitive: {
    subjectId: "subj_psychiatric_nursing",
    topicId: "topic_psychiatric_nursing_disorders",
    reason: "MMSE cognitive impairment scoring maps to disorders within Psychiatric Nursing.",
  },
  topic_psychiatric_nursing_dementia: {
    subjectId: "subj_psychiatric_nursing",
    topicId: "topic_psychiatric_nursing_disorders",
    reason: "Dementia catastrophic reaction intervention maps to disorders within Psychiatric Nursing.",
  },
  topic_psychiatric_nursing_grief: {
    subjectId: "subj_psychiatric_nursing",
    topicId: "topic_psychiatric_nursing_communication",
    reason: "Kübler-Ross grief stages guide therapeutic communication within Psychiatric Nursing.",
  },
  topic_psychiatric_nursing_substance_abuse: {
    subjectId: "subj_psychiatric_nursing",
    topicId: "topic_psychiatric_nursing_disorders",
    reason: "Acute substance intoxication/hallucinations map to disorders within Psychiatric Nursing.",
  },
  topic_psychiatric_nursing_thought_process: {
    subjectId: "subj_psychiatric_nursing",
    topicId: "topic_psychiatric_nursing_disorders",
    reason: "Mental Status Examination thought-process symptom maps to disorders within Psychiatric Nursing.",
  },
};

const NURSING_MANAGEMENT_PATTERN =
  /\b(priority|nursing action|nursing intervention|nursing care|appropriate nursing|position|positioning|educat(?:e|ed|ion)|teach(?:ing)?|rehabilitat|what will you do|monitor(?:ed|ing)?|prevent(?:ing|ion)?|administer(?:ing|ed)?|clean(?:ing)?|discard(?:ed)?|remov(?:e|ed)|fit(?:ting)?)\b/i;

function selectConceptId(topicId, questionText, conceptMap) {
  const prefersMgmt = NURSING_MANAGEMENT_PATTERN.test(questionText || "");
  const preferredId = prefersMgmt
    ? `concept_${topicId}_nursing_management`
    : `concept_${topicId}_definition`;
  if (conceptMap.has(preferredId)) {
    return preferredId;
  }
  const fallbackId = `concept_${topicId}_definition`;
  if (conceptMap.has(fallbackId)) {
    return fallbackId;
  }
  throw new Error(`No valid concept found for topicId=${topicId}`);
}

function main() {
  const subjects = JSON.parse(fs.readFileSync(SUBJECTS_PATH, "utf8"));
  const topics = JSON.parse(fs.readFileSync(TOPICS_PATH, "utf8"));
  const concepts = JSON.parse(fs.readFileSync(CONCEPTS_PATH, "utf8"));
  const questions = JSON.parse(fs.readFileSync(QUESTIONS_PATH, "utf8"));

  const subjectSet = new Set(subjects.map((s) => s.id));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const conceptMap = new Map(concepts.map((c) => [c.id, c]));

  const repairs = [];

  const updatedQuestions = questions.map((q) => {
    const topicValid = topicMap.has(q.topicId);
    const conceptValid = conceptMap.has(q.conceptId);

    if (topicValid && conceptValid) {
      return q;
    }

    const rule = QUESTION_OVERRIDES[q.id] || TOPIC_MAP[q.topicId];
    if (!rule) {
      throw new Error(`Missing repair mapping for question=${q.id}, subject=${q.subjectId}, topic=${q.topicId}`);
    }

    const targetTopic = topicMap.get(rule.topicId);
    if (!targetTopic) {
      throw new Error(`Invalid target topicId=${rule.topicId} for question=${q.id}`);
    }
    if (!subjectSet.has(rule.subjectId) || targetTopic.subjectId !== rule.subjectId) {
      throw new Error(
        `Hierarchy mismatch for question=${q.id}: target subjectId=${rule.subjectId}, topic.subjectId=${targetTopic.subjectId}`
      );
    }

    const newConceptId = selectConceptId(rule.topicId, q.questionText, conceptMap);
    const targetConcept = conceptMap.get(newConceptId);
    if (!targetConcept || targetConcept.topicId !== rule.topicId || targetConcept.subjectId !== rule.subjectId) {
      throw new Error(`Concept hierarchy mismatch for question=${q.id}, conceptId=${newConceptId}`);
    }

    const auditRecord = {
      questionId: q.id,
      subjectId: rule.subjectId,
      ...(rule.subjectId !== q.subjectId ? { oldSubjectId: q.subjectId } : {}),
      oldTopicId: q.topicId,
      newTopicId: rule.topicId,
      oldConceptId: q.conceptId,
      newConceptId,
      reason: rule.reason,
    };
    repairs.push(auditRecord);

    return {
      ...q,
      subjectId: rule.subjectId,
      topicId: rule.topicId,
      conceptId: newConceptId,
    };
  });

  // Validate post-repair invariants strictly before writing anything
  for (const q of updatedQuestions) {
    if (!subjectSet.has(q.subjectId)) {
      throw new Error(`Orphaned subjectId after repair: ${q.id} -> ${q.subjectId}`);
    }
    const t = topicMap.get(q.topicId);
    if (!t) {
      throw new Error(`Orphaned topicId after repair: ${q.id} -> ${q.topicId}`);
    }
    const c = conceptMap.get(q.conceptId);
    if (!c) {
      throw new Error(`Orphaned conceptId after repair: ${q.id} -> ${q.conceptId}`);
    }
    if (t.subjectId !== q.subjectId) {
      throw new Error(`Subject/topic mismatch after repair: ${q.id}`);
    }
    if (c.topicId !== q.topicId || c.subjectId !== q.subjectId) {
      throw new Error(`Topic/concept mismatch after repair: ${q.id}`);
    }
  }

  fs.writeFileSync(QUESTIONS_PATH, JSON.stringify(updatedQuestions, null, 2) + "\n", "utf8");

  const subjectChanges = repairs.filter((r) => r.oldSubjectId).length;
  const auditPayload = {
    schemaVersion: "1.0.0",
    generatedBy: "scripts/repair-question-mappings.js",
    totalQuestions: updatedQuestions.length,
    totalRepaired: repairs.length,
    subjectReclassifications: subjectChanges,
    repairs,
  };
  fs.writeFileSync(AUDIT_PATH, JSON.stringify(auditPayload, null, 2) + "\n", "utf8");

  console.log(
    JSON.stringify(
      {
        status: "ok",
        totalQuestions: updatedQuestions.length,
        totalRepaired: repairs.length,
        subjectReclassifications: subjectChanges,
        auditPath: path.relative(process.cwd(), AUDIT_PATH),
      },
      null,
      2
    )
  );
}

main();
