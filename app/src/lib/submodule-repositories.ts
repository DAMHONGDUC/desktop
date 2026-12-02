import { getObject, setObject } from './local-storage'

/**
 * Submodules opened from their parent repository, as in Fork: the app tracks
 * them like any repository (it needs a database entry to run git on them),
 * but they stay out of the repository list and the toolbar offers a way back
 * to the parent.
 *
 * Stored in localStorage as child repository id → parent repository id.
 */
export type SubmoduleParents = { readonly [childId: string]: number }

const StorageKey = 'submodule-repositories'
const ChangedEvent = 'submodule-repositories-changed'

export function getSubmoduleParents(): SubmoduleParents {
  const stored = getObject<SubmoduleParents>(StorageKey)
  return stored !== undefined && typeof stored === 'object' && stored !== null
    ? stored
    : {}
}

/** Subscribe to changes; returns an unsubscribe function. */
export function onSubmoduleParentsChanged(cb: () => void) {
  window.addEventListener(ChangedEvent, cb)
  return () => window.removeEventListener(ChangedEvent, cb)
}

/** Record that a repository was opened as a submodule of another. */
export function setSubmoduleParent(childId: number, parentId: number) {
  const current = getSubmoduleParents()
  if (current[childId] === parentId) {
    return
  }
  setObject(StorageKey, { ...current, [childId]: parentId })
  window.dispatchEvent(new Event(ChangedEvent))
}

/**
 * The parent of a repository opened as a submodule, or null when it isn't
 * one or its parent is no longer in the app (it then shows up as a regular
 * repository again).
 */
export function findSubmoduleParent<T extends { readonly id: number }>(
  repository: { readonly id: number },
  repositories: ReadonlyArray<T>,
  parents: SubmoduleParents = getSubmoduleParents()
): T | null {
  const parentId = parents[repository.id]
  if (parentId === undefined) {
    return null
  }
  return repositories.find(r => r.id === parentId) ?? null
}
