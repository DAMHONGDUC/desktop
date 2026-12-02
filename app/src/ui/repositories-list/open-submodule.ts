import * as Path from 'path'
import { readFile } from 'fs/promises'
import { Repository } from '../../models/repository'
import { FoldoutType } from '../../lib/app-state'
import { listSubmodules } from '../../lib/git/submodule'
import {
  getSubmoduleParents,
  setSubmoduleParent,
} from '../../lib/submodule-repositories'
import { Dispatcher } from '../dispatcher'
import { Repositoryish } from './group-repositories'

/**
 * Submodule paths configured in a repository's .gitmodules, read straight
 * from the file so the whole repository list can be checked without running
 * git for each one. Includes submodules that aren't initialized yet.
 */
export async function readConfiguredSubmodulePaths(
  repository: Repositoryish
): Promise<ReadonlyArray<string>> {
  if (!(repository instanceof Repository) || repository.missing) {
    return []
  }
  try {
    const text = await readFile(
      Path.join(repository.path, '.gitmodules'),
      'utf8'
    )
    return [...text.matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)].map(m => m[1])
  } catch {
    return []
  }
}

/** Initialized submodules of a repository, as paths relative to it. */
export async function getSubmodulePaths(
  repository: Repositoryish
): Promise<ReadonlyArray<string>> {
  if (!(repository instanceof Repository) || repository.missing) {
    return []
  }
  try {
    const submodules = await listSubmodules(repository)
    return submodules.map(s => s.path)
  } catch (e) {
    log.error(`Could not list submodules of ${repository.path}`, e)
    return []
  }
}

/**
 * Switch to a submodule of `parent`, as Fork does: the submodule is tracked
 * by the app but kept out of the repository list, and the toolbar offers a
 * way back to the parent. A repository the user had already added on its own
 * stays in the list. `submodulePath` is relative to `parent`, or absolute.
 */
export async function openSubmodule(
  dispatcher: Dispatcher,
  parent: Repository,
  submodulePath: string,
  repositories: ReadonlyArray<Repositoryish>
) {
  const fullPath = Path.resolve(parent.path, submodulePath)
  const alreadyAdded = repositories.some(r => Path.resolve(r.path) === fullPath)

  const [submodule] = await dispatcher.addRepositories([fullPath])
  if (submodule === undefined) {
    return
  }

  const openedBefore = getSubmoduleParents()[submodule.id] !== undefined
  if (!alreadyAdded || openedBefore) {
    setSubmoduleParent(submodule.id, parent.id)
  }

  await dispatcher.closeFoldout(FoldoutType.Repository)
  await dispatcher.selectRepository(submodule)
}
