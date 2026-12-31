import { getSourceById } from "./sourceRegistry.ts";
import { validateResponseHeaders, validateSourceUrl } from "./urlSecurity.ts";
import type { RawKnowledgeDocument } from "./documentPipeline.ts";

export type IngestionStatus =
  | "SUCCESS"
  | "EMPTY_SOURCE"
  | "INACCESSIBLE_SOURCE"
  | "REJECTED";

export interface PubMedIngestionResult {
  status: IngestionStatus;
  sourceId: "SRC_NCBI_PUBMED";
  query: string;
  retrievedAt: string;
  documents: RawKnowledgeDocument[];
  attempts: number;
  error?: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractTag(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = xml.match(re);
  return match ? decodeXmlEntities(match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()) : "";
}

function parsePubMedXmlArticles(
  xml: string,
  retrievedAt: string,
  subject?: string
): RawKnowledgeDocument[] {
  const articleMatches = xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/gi) || [];
  const docs: RawKnowledgeDocument[] = [];

  for (const block of articleMatches) {
    const pmid = extractTag(block, "PMID");
    const title = extractTag(block, "ArticleTitle");
    const abstractMatches = block.match(/<AbstractText[^>]*>[\s\S]*?<\/AbstractText>/gi) || [];
    const abstractText = abstractMatches
      .map((m) => decodeXmlEntities(m.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()))
      .filter(Boolean)
      .join("\n\n");

    const pubYear = extractTag(block, "Year");
    const journal = extractTag(block, "Title");
    const doiMatch = block.match(/<ArticleId[^>]*IdType=["']doi["'][^>]*>([\s\S]*?)<\/ArticleId>/i);
    const doi = doiMatch ? decodeXmlEntities(doiMatch[1].trim()) : undefined;
    const authorMatches = block.match(/<Author[\s\S]*?<\/Author>/gi) || [];
    const authors = authorMatches
      .map((a) => `${extractTag(a, "ForeName")} ${extractTag(a, "LastName")}`.trim())
      .filter(Boolean);

    if (!pmid || !title || !abstractText) continue;

    const citationHeader = [
      title,
      authors.length > 0 ? `Authors: ${authors.join(", ")}` : "",
      journal ? `Journal: ${journal}` : "",
      doi ? `DOI: ${doi}` : "",
      `PMID: ${pmid}`,
    ]
      .filter(Boolean)
      .join("\n");

    docs.push({
      documentId: `pubmed_${pmid}`,
      sourceId: "SRC_NCBI_PUBMED",
      sourceUrl: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      organization: journal
        ? `${journal} (indexed via NLM PubMed)`
        : "National Library of Medicine (NIH) — PubMed",
      title,
      text: `${citationHeader}\n\n${abstractText}`,
      publicationDate: pubYear || undefined,
      retrievedAt,
      contentType: "abstract/pubmed",
      subject,
      licenseClassification: "NCBI_EUTILITIES_METADATA_ABSTRACT",
      legalClearance: "CLEARED",
    });
  }

  return docs;
}

async function fetchWithRetry(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  maxRetries: number,
  baseDelayMs: number,
  timeoutMs: number
): Promise<{ response?: Response; attempts: number; error?: string }> {
  let lastError = "Network error";
  const totalAttempts = Math.max(1, maxRetries + 1);

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    if (typeof timer.unref === "function") timer.unref();

    try {
      const response = await fetchFn(url, { ...init, signal: controller.signal });
      if (response.ok) {
        return { response, attempts: attempt };
      }
      // Retry only on transient rate-limit / server errors
      if (response.status === 429 || response.status >= 500) {
        lastError = `HTTP ${response.status}`;
      } else {
        return { response, attempts: attempt };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Network error";
    } finally {
      clearTimeout(timer);
    }

    if (attempt < totalAttempts && baseDelayMs > 0) {
      const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return { attempts: totalAttempts, error: lastError };
}

/**
 * Fetches authoritative nursing/medical abstracts via the official NCBI PubMed
 * E-utilities API. Strictly validates URLs via SSRF guard, enforces timeout +
 * bounded exponential retry on transient failures, and distinguishes
 * INACCESSIBLE_SOURCE vs EMPTY_SOURCE vs REJECTED vs SUCCESS.
 */
export async function fetchPubMedArticles(
  searchTerm: string,
  options: {
    maxResults?: number;
    subject?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    maxRetries?: number;
    retryBaseDelayMs?: number;
    apiEndpointOverride?: string;
  } = {}
): Promise<PubMedIngestionResult> {
  const retrievedAt = new Date().toISOString();
  const source = getSourceById("SRC_NCBI_PUBMED");
  if (!source || !source.apiEndpoint || !source.ingestionPermitted) {
    return {
      status: "REJECTED",
      sourceId: "SRC_NCBI_PUBMED",
      query: searchTerm,
      retrievedAt,
      documents: [],
      attempts: 0,
      error: "PubMed source is not permitted in registry",
    };
  }

  const trimmedTerm = searchTerm.trim();
  if (!trimmedTerm) {
    return {
      status: "REJECTED",
      sourceId: "SRC_NCBI_PUBMED",
      query: searchTerm,
      retrievedAt,
      documents: [],
      attempts: 0,
      error: "Search term cannot be empty",
    };
  }

  const retmax = Math.min(10, Math.max(1, Math.floor(options.maxResults ?? 3)));
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRetries = options.maxRetries ?? 2;
  const retryBaseDelayMs = options.retryBaseDelayMs ?? 250;
  const endpoint = (options.apiEndpointOverride ?? source.apiEndpoint).replace(/\/+$/, "");

  const searchUrl = `${endpoint}/esearch.fcgi?db=pubmed&retmode=json&retmax=${retmax}&term=${encodeURIComponent(trimmedTerm)}`;
  const searchCheck = validateSourceUrl(searchUrl, source.allowedHosts);
  if (!searchCheck.allowed || !searchCheck.normalizedUrl) {
    return {
      status: "REJECTED",
      sourceId: "SRC_NCBI_PUBMED",
      query: trimmedTerm,
      retrievedAt,
      documents: [],
      attempts: 0,
      error: searchCheck.reason,
    };
  }

  try {
    const searchAttempt = await fetchWithRetry(
      fetchFn,
      searchCheck.normalizedUrl,
      { headers: { Accept: "application/json" } },
      maxRetries,
      retryBaseDelayMs,
      timeoutMs
    );
    if (!searchAttempt.response) {
      return {
        status: "INACCESSIBLE_SOURCE",
        sourceId: "SRC_NCBI_PUBMED",
        query: trimmedTerm,
        retrievedAt,
        documents: [],
        attempts: searchAttempt.attempts,
        error: `esearch failed: ${searchAttempt.error}`,
      };
    }
    const searchRes = searchAttempt.response;
    if (!searchRes.ok) {
      return {
        status: "INACCESSIBLE_SOURCE",
        sourceId: "SRC_NCBI_PUBMED",
        query: trimmedTerm,
        retrievedAt,
        documents: [],
        attempts: searchAttempt.attempts,
        error: `esearch HTTP ${searchRes.status}`,
      };
    }

    const searchJson = (await searchRes.json()) as {
      esearchresult?: { idlist?: string[] };
    };
    const idList = searchJson?.esearchresult?.idlist ?? [];
    if (!Array.isArray(idList) || idList.length === 0) {
      return {
        status: "EMPTY_SOURCE",
        sourceId: "SRC_NCBI_PUBMED",
        query: trimmedTerm,
        retrievedAt,
        documents: [],
        attempts: searchAttempt.attempts,
      };
    }

    const fetchUrl = `${endpoint}/efetch.fcgi?db=pubmed&retmode=xml&id=${encodeURIComponent(idList.join(","))}`;
    const fetchCheck = validateSourceUrl(fetchUrl, source.allowedHosts);
    if (!fetchCheck.allowed || !fetchCheck.normalizedUrl) {
      return {
        status: "REJECTED",
        sourceId: "SRC_NCBI_PUBMED",
        query: trimmedTerm,
        retrievedAt,
        documents: [],
        attempts: searchAttempt.attempts,
        error: fetchCheck.reason,
      };
    }

    const xmlAttempt = await fetchWithRetry(
      fetchFn,
      fetchCheck.normalizedUrl,
      { headers: { Accept: "application/xml" } },
      maxRetries,
      retryBaseDelayMs,
      timeoutMs
    );
    const totalAttempts = searchAttempt.attempts + xmlAttempt.attempts;
    if (!xmlAttempt.response) {
      return {
        status: "INACCESSIBLE_SOURCE",
        sourceId: "SRC_NCBI_PUBMED",
        query: trimmedTerm,
        retrievedAt,
        documents: [],
        attempts: totalAttempts,
        error: `efetch failed: ${xmlAttempt.error}`,
      };
    }
    const xmlRes = xmlAttempt.response;
    if (!xmlRes.ok) {
      return {
        status: "INACCESSIBLE_SOURCE",
        sourceId: "SRC_NCBI_PUBMED",
        query: trimmedTerm,
        retrievedAt,
        documents: [],
        attempts: totalAttempts,
        error: `efetch HTTP ${xmlRes.status}`,
      };
    }

    const headerCheck = validateResponseHeaders(
      xmlRes.headers.get("content-type"),
      xmlRes.headers.get("content-length")
    );
    if (!headerCheck.valid) {
      return {
        status: "REJECTED",
        sourceId: "SRC_NCBI_PUBMED",
        query: trimmedTerm,
        retrievedAt,
        documents: [],
        attempts: totalAttempts,
        error: headerCheck.reason,
      };
    }

    const xml = await xmlRes.text();
    const documents = parsePubMedXmlArticles(xml, retrievedAt, options.subject);
    return {
      status: documents.length > 0 ? "SUCCESS" : "EMPTY_SOURCE",
      sourceId: "SRC_NCBI_PUBMED",
      query: trimmedTerm,
      retrievedAt,
      documents,
      attempts: totalAttempts,
    };
  } catch (err) {
    return {
      status: "INACCESSIBLE_SOURCE",
      sourceId: "SRC_NCBI_PUBMED",
      query: trimmedTerm,
      retrievedAt,
      documents: [],
      attempts: 1,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
