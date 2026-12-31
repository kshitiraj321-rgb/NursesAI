import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { KnowledgeChunkRecord } from "./documentPipeline.ts";
import type { AuthoritativeSource } from "./sourceRegistry.ts";
import type { IndexedChunk } from "./hybridRetriever.ts";

export interface KnowledgeDocumentRecord {
  documentId: string;
  sourceId: string;
  title: string;
  sourceUrl: string;
  documentVersion: string;
  contentHash: string;
  retrievedAt: string;
  chunkIds: string[];
}

export interface KnowledgeStoreSnapshot {
  version: 1;
  updatedAt: string;
  sources: Record<string, AuthoritativeSource>;
  documents: Record<string, KnowledgeDocumentRecord>;
  chunks: Record<string, IndexedChunk>;
}

export interface KnowledgeStore {
  upsertSource(source: AuthoritativeSource): void;
  upsertDocumentAndChunks(
    docMeta: Omit<KnowledgeDocumentRecord, "chunkIds">,
    chunks: KnowledgeChunkRecord[]
  ): { inserted: number; skippedDuplicate: boolean };
  getDocumentHashes(): Set<string>;
  getAllChunks(): IndexedChunk[];
  getStats(): { sources: number; documents: number; chunks: number };
  promoteChunk(
    chunkId: string,
    status: IndexedChunk["verificationStatus"]
  ): IndexedChunk | null;
  save(): void;
}

export interface FileKnowledgeStoreOptions {
  /**
   * When true and the primary store file is corrupted JSON, recover from
   * `${filePath}.bak` while still preserving the corrupted file as
   * `${filePath}.corrupt.<timestamp>`. Defaults to false (fail fast).
   */
  allowBackupRecovery?: boolean;
  /** Maximum milliseconds to wait for the inter-process lockfile. */
  lockTimeoutMs?: number;
  /** Stale lock age threshold in milliseconds before recovery. */
  staleLockMs?: number;
}

export class KnowledgeStoreCorruptionError extends Error {
  public readonly filePath: string;
  public readonly quarantinedPath?: string;

  constructor(message: string, filePath: string, quarantinedPath?: string) {
    super(message);
    this.name = "KnowledgeStoreCorruptionError";
    this.filePath = filePath;
    this.quarantinedPath = quarantinedPath;
  }
}

function emptySnapshot(): KnowledgeStoreSnapshot {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    sources: {},
    documents: {},
    chunks: {},
  };
}

function parseSnapshot(raw: string, filePath: string): KnowledgeStoreSnapshot {
  const parsed = JSON.parse(raw) as Partial<KnowledgeStoreSnapshot>;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new KnowledgeStoreCorruptionError(
      `Knowledge store at ${filePath} is not a JSON object`,
      filePath
    );
  }
  return {
    version: 1,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    sources: parsed.sources && typeof parsed.sources === "object" ? parsed.sources : {},
    documents: parsed.documents && typeof parsed.documents === "object" ? parsed.documents : {},
    chunks: parsed.chunks && typeof parsed.chunks === "object" ? parsed.chunks : {},
  };
}

function sleepSync(ms: number): void {
  const end = Date.now() + ms;
  const buf = new SharedArrayBuffer(4);
  const view = new Int32Array(buf);
  while (Date.now() < end) {
    Atomics.wait(view, 0, 0, Math.min(20, Math.max(1, end - Date.now())));
  }
}

function withFileLock<T>(
  lockPath: string,
  timeoutMs: number,
  staleLockMs: number,
  fn: () => T
): T {
  const deadline = Date.now() + timeoutMs;
  let acquired = false;
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  while (!acquired) {
    try {
      const fd = fs.openSync(lockPath, "wx");
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }), "utf8");
      fs.closeSync(fd);
      acquired = true;
    } catch (err: any) {
      if (err?.code !== "EEXIST") throw err;
      try {
        const stat = fs.statSync(lockPath);
        if (Date.now() - stat.mtimeMs > staleLockMs) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        // Lock was released between open and stat; retry immediately
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out acquiring knowledge store lock: ${lockPath}`);
      }
      sleepSync(15);
    }
  }

  try {
    return fn();
  } finally {
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // Ignore if already removed
    }
  }
}

function quarantineFile(resolved: string): string | undefined {
  if (!fs.existsSync(resolved)) return undefined;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const quarantinePath = `${resolved}.corrupt.${stamp}`;
  try {
    fs.copyFileSync(resolved, quarantinePath);
    return quarantinePath;
  } catch {
    return undefined;
  }
}

function readSnapshotSafe(
  resolved: string,
  bakPath: string,
  allowBackupRecovery: boolean
): KnowledgeStoreSnapshot {
  if (!fs.existsSync(resolved)) return emptySnapshot();
  const raw = fs.readFileSync(resolved, "utf8");
  try {
    return parseSnapshot(raw, resolved);
  } catch (err) {
    const quarantinedPath = quarantineFile(resolved);
    if (allowBackupRecovery && fs.existsSync(bakPath)) {
      const bakRaw = fs.readFileSync(bakPath, "utf8");
      const recovered = parseSnapshot(bakRaw, bakPath);
      return recovered;
    }
    const reason = err instanceof Error ? err.message : String(err);
    throw new KnowledgeStoreCorruptionError(
      `Malformed knowledge store JSON at ${resolved}: ${reason}`,
      resolved,
      quarantinedPath
    );
  }
}

function writeSnapshotAtomic(
  resolved: string,
  bakPath: string,
  snapshot: KnowledgeStoreSnapshot
): void {
  // Keep last known-good backup before replacing primary file
  if (fs.existsSync(resolved)) {
    fs.copyFileSync(resolved, bakPath);
  }

  const tmpPath = `${resolved}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), "utf8");
    fs.renameSync(tmpPath, resolved);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors for temporary file
    }
    throw err;
  }
}

function applyUpsertDoc(
  snapshot: KnowledgeStoreSnapshot,
  docMeta: Omit<KnowledgeDocumentRecord, "chunkIds">,
  chunks: KnowledgeChunkRecord[]
): { inserted: number; skippedDuplicate: boolean } {
  const existing = snapshot.documents[docMeta.documentId];
  if (existing && existing.contentHash === docMeta.contentHash) {
    return { inserted: 0, skippedDuplicate: true };
  }

  if (existing) {
    for (const oldId of existing.chunkIds) {
      if (snapshot.chunks[oldId]) {
        snapshot.chunks[oldId] = {
          ...snapshot.chunks[oldId],
          versionLifecycle: "SUPERSEDED",
        };
      }
    }
  }

  const chunkIds: string[] = [];
  for (const chunk of chunks) {
    snapshot.chunks[chunk.chunkId] = chunk;
    chunkIds.push(chunk.chunkId);
  }

  snapshot.documents[docMeta.documentId] = { ...docMeta, chunkIds };
  snapshot.updatedAt = new Date().toISOString();
  return { inserted: chunks.length, skippedDuplicate: false };
}

/**
 * Hardened JSON-backed Knowledge Store adapter (local / single-host compatibility).
 *
 * Improvements over naive in-memory writeback:
 * 1. Atomic lockfile serialization (`wx` lock + stale-lock recovery).
 * 2. Reload-and-merge inside the lock on `save()` so concurrent instances
 *    never silently overwrite each other's sources/documents/chunks.
 * 3. Unique PID+UUID temp file for atomic rename (eliminates `.tmp` collisions).
 * 4. `.bak` backup written on every clean save; corrupted files are quarantined
 *    to `.corrupt.<timestamp>` and fail fast with `KnowledgeStoreCorruptionError`
 *    unless `allowBackupRecovery: true` is explicitly opted in.
 *
 * For multi-instance cloud deployments, use `createFirestoreKnowledgeStore`.
 */
export function createFileKnowledgeStore(
  filePath: string,
  options: FileKnowledgeStoreOptions = {}
): KnowledgeStore {
  const resolved = path.resolve(filePath);
  const bakPath = `${resolved}.bak`;
  const lockPath = `${resolved}.lock`;
  const allowBackupRecovery = options.allowBackupRecovery ?? false;
  const lockTimeoutMs = options.lockTimeoutMs ?? 5_000;
  const staleLockMs = options.staleLockMs ?? 15_000;

  let state: KnowledgeStoreSnapshot = readSnapshotSafe(
    resolved,
    bakPath,
    allowBackupRecovery
  );

  // Track pending operations so `save()` merges safely onto the latest disk state
  const pendingSources: AuthoritativeSource[] = [];
  const pendingDocs: {
    docMeta: Omit<KnowledgeDocumentRecord, "chunkIds">;
    chunks: KnowledgeChunkRecord[];
  }[] = [];

  return {
    upsertSource(source) {
      state.sources[source.sourceId] = source;
      state.updatedAt = new Date().toISOString();
      pendingSources.push(source);
    },

    upsertDocumentAndChunks(docMeta, chunks) {
      const result = applyUpsertDoc(state, docMeta, chunks);
      if (!result.skippedDuplicate) {
        pendingDocs.push({ docMeta, chunks });
      }
      return result;
    },

    getDocumentHashes() {
      const set = new Set<string>();
      for (const doc of Object.values(state.documents)) {
        set.add(doc.contentHash);
      }
      return set;
    },

    getAllChunks() {
      return Object.values(state.chunks);
    },

    getStats() {
      return {
        sources: Object.keys(state.sources).length,
        documents: Object.keys(state.documents).length,
        chunks: Object.keys(state.chunks).length,
      };
    },

    promoteChunk(chunkId, status) {
      if (!chunkId || typeof chunkId !== "string") return null;
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      return withFileLock(lockPath, lockTimeoutMs, staleLockMs, () => {
        const latest = readSnapshotSafe(resolved, bakPath, allowBackupRecovery);
        const existing = latest.chunks[chunkId];
        if (!existing) {
          return null;
        }
        const updatedChunk: IndexedChunk = {
          ...existing,
          verificationStatus: status,
        };
        latest.chunks[chunkId] = updatedChunk;
        latest.updatedAt = new Date().toISOString();

        writeSnapshotAtomic(resolved, bakPath, latest);

        // Update in-memory state ONLY after atomic rename succeeds
        state.chunks[chunkId] = { ...updatedChunk };
        state.updatedAt = latest.updatedAt;
        return { ...updatedChunk };
      });
    },

    save() {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      withFileLock(lockPath, lockTimeoutMs, staleLockMs, () => {
        const latest = readSnapshotSafe(resolved, bakPath, allowBackupRecovery);

        for (const source of pendingSources) {
          latest.sources[source.sourceId] = source;
        }
        for (const item of pendingDocs) {
          applyUpsertDoc(latest, item.docMeta, item.chunks);
        }
        latest.updatedAt = new Date().toISOString();

        writeSnapshotAtomic(resolved, bakPath, latest);

        state = latest;
        pendingSources.length = 0;
        pendingDocs.length = 0;
      });
    },
  };
}
