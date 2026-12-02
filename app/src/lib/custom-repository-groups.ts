import { getObject, setObject } from './local-storage'

/**
 * User-defined repository groups shown at the top of the repository list,
 * each separated from the next by a divider.
 *
 * Stored in localStorage so no database migration is needed.
 */
export interface ICustomRepositoryGroups {
  /** Group names, in display order. */
  readonly groups: ReadonlyArray<string>
  /** Repository id → group name. */
  readonly assignments: { readonly [repositoryId: string]: string }
}

/**
 * Name of the system group holding every repository that isn't in a custom
 * group. It can't be renamed or deleted, and no custom group may share it.
 */
export const DefaultRepositoryGroupName = 'Default'

/** Whether a custom group name would clash with the system Default group. */
export function isReservedRepositoryGroupName(name: string) {
  return name.trim().toLowerCase() === DefaultRepositoryGroupName.toLowerCase()
}

const StorageKey = 'custom-repository-groups'
const ChangedEvent = 'custom-repository-groups-changed'

const Empty: ICustomRepositoryGroups = { groups: [], assignments: {} }

export function getCustomRepositoryGroups(): ICustomRepositoryGroups {
  const stored = getObject<ICustomRepositoryGroups>(StorageKey)
  if (
    stored === undefined ||
    !Array.isArray(stored.groups) ||
    typeof stored.assignments !== 'object' ||
    stored.assignments === null
  ) {
    return Empty
  }
  return stored
}

function save(value: ICustomRepositoryGroups) {
  setObject(StorageKey, value)
  window.dispatchEvent(new Event(ChangedEvent))
}

/** Subscribe to changes; returns an unsubscribe function. */
export function onCustomRepositoryGroupsChanged(cb: () => void) {
  window.addEventListener(ChangedEvent, cb)
  return () => window.removeEventListener(ChangedEvent, cb)
}

/** Create a group if it doesn't exist and optionally move a repository into it. */
export function addRepositoryToGroup(name: string, repositoryId?: number) {
  const current = getCustomRepositoryGroups()
  const groups = current.groups.includes(name)
    ? current.groups
    : [...current.groups, name]
  const assignments =
    repositoryId === undefined
      ? current.assignments
      : { ...current.assignments, [repositoryId]: name }
  save({ groups, assignments })
}

export function removeRepositoryFromGroup(repositoryId: number) {
  const current = getCustomRepositoryGroups()
  const assignments = { ...current.assignments }
  delete assignments[repositoryId]
  save({ ...current, assignments })
}

export function renameCustomRepositoryGroup(oldName: string, newName: string) {
  const current = getCustomRepositoryGroups()
  if (oldName === newName || current.groups.includes(newName)) {
    return
  }
  const groups = current.groups.map(g => (g === oldName ? newName : g))
  const assignments: { [id: string]: string } = {}
  for (const [id, g] of Object.entries(current.assignments)) {
    assignments[id] = g === oldName ? newName : g
  }
  save({ groups, assignments })
}

/** Delete a group; its repositories return to their default groups. */
export function deleteCustomRepositoryGroup(name: string) {
  const current = getCustomRepositoryGroups()
  const assignments: { [id: string]: string } = {}
  for (const [id, g] of Object.entries(current.assignments)) {
    if (g !== name) {
      assignments[id] = g
    }
  }
  save({ groups: current.groups.filter(g => g !== name), assignments })
}

/** Move a group up (-1) or down (+1) in display order. */
export function moveCustomRepositoryGroup(name: string, delta: -1 | 1) {
  const current = getCustomRepositoryGroups()
  const from = current.groups.indexOf(name)
  const to = from + delta
  if (from === -1 || to < 0 || to >= current.groups.length) {
    return
  }
  const groups = [...current.groups]
  groups.splice(from, 1)
  groups.splice(to, 0, name)
  save({ ...current, groups })
}
