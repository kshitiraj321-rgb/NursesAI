const DEFAULT_API_BASE_URL = "https://nursesai.onrender.com";

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim();
  const base = trimmed && trimmed.length > 0 ? trimmed : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, "");
}

function readPublicApiUrl(): string | undefined {
  if (typeof process === "undefined" || !process.env) {
    return undefined;
  }
  const env: Record<string, string | undefined> = process.env;
  return env["EXPO_PUBLIC_API_URL"];
}

/**
 * Centralized backend API base URL.
 * Reads `EXPO_PUBLIC_API_URL` and falls back to the default Render deployment URL.
 * Never store secrets in this file or in EXPO_PUBLIC_* variables.
 */
export const API_BASE_URL: string = normalizeBaseUrl(readPublicApiUrl());

/**
 * Build a full backend API URL from a relative path.
 * Ensures exactly one slash separates `API_BASE_URL` and `path`.
 */
export function getApiUrl(path: string): string {
  const normalizedPath = path.trim().replace(/^\/+/, "");
  if (!normalizedPath) {
    return API_BASE_URL;
  }
  return `${API_BASE_URL}/${normalizedPath}`;
}
