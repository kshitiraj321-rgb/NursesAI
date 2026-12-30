/**
 * Strict SSRF & URL validation guard for external knowledge acquisition.
 * Rejects non-HTTPS URLs, private/loopback/metadata hosts, and hosts outside
 * the explicit source allowlist.
 */

const BLOCKED_IP_OR_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./, // Link-local / cloud metadata (e.g. AWS/GCP 169.254.169.254)
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /^\[?fc[0-9a-f]{2}:/i,
  /^\[?fd[0-9a-f]{2}:/i,
  /^\[?fe80:/i,
];

const ALLOWED_CONTENT_TYPES = [
  "application/xml",
  "text/xml",
  "application/json",
  "text/plain",
  "application/atom+xml",
  "application/rss+xml",
];

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB strict ceiling

export interface UrlValidationResult {
  allowed: boolean;
  reason?: string;
  normalizedUrl?: string;
}

export function validateSourceUrl(
  rawUrl: string,
  allowedHosts: string[]
): UrlValidationResult {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { allowed: false, reason: "Empty URL" };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { allowed: false, reason: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "https:") {
    return { allowed: false, reason: `Disallowed protocol: ${parsed.protocol}` };
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_IP_OR_HOST_PATTERNS.some((re) => re.test(host))) {
    return { allowed: false, reason: `Blocked internal/metadata host: ${host}` };
  }

  if (parsed.username || parsed.password) {
    return { allowed: false, reason: "Embedded URL credentials are disallowed" };
  }

  const allowSet = new Set(allowedHosts.map((h) => h.toLowerCase()));
  if (!allowSet.has(host)) {
    return { allowed: false, reason: `Host not in source allowlist: ${host}` };
  }

  return { allowed: true, normalizedUrl: parsed.toString() };
}

export function validateResponseHeaders(
  contentType: string | null,
  contentLengthHeader: string | null
): { valid: boolean; reason?: string } {
  if (contentLengthHeader) {
    const length = Number(contentLengthHeader);
    if (Number.isFinite(length) && length > MAX_DOCUMENT_BYTES) {
      return { valid: false, reason: `Payload exceeds ${MAX_DOCUMENT_BYTES} byte limit` };
    }
  }

  if (contentType) {
    const baseType = contentType.split(";")[0].trim().toLowerCase();
    if (!ALLOWED_CONTENT_TYPES.includes(baseType)) {
      return { valid: false, reason: `Disallowed content type: ${baseType}` };
    }
  }

  return { valid: true };
}
