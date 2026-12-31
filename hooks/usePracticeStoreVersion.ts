import { useSyncExternalStore } from "react";
import { practiceRepository } from "../data/practice/repository";

/**
 * Subscribes a React component to `practiceRepository` in-memory cache and
 * hydration mutations so views stay reactive without manual polling.
 */
export function usePracticeStoreVersion(): number {
  return useSyncExternalStore(
    practiceRepository.subscribe,
    practiceRepository.getCacheVersion,
    practiceRepository.getCacheVersion
  );
}
