import { git, GitError } from './core'
import { Repository } from '../../models/repository'
import {
  IStashListEntry,
  StashedChangesLoadStates,
} from '../../models/stash-entry'
import {
  AppFileStatusKind,
  WorkingDirectoryFileChange,
} from '../../models/status'
import { stageFiles } from './update-index'
import { createLogParser } from './git-delimiter-parser'
import { createDesktopStashMessage } from './stash'
import { coerceToString } from './coerce-to-string'

/** Desktop's marker at the end of a message, with the space before it. */
const desktopMarkerRe = /\s*!!GitHub_Desktop<(.+)>$/

/** Git's prefix: `On <branch>: ` for a named stash, `WIP on <branch>: ` else. */
const stashPrefixRe = /^(?:WIP on|On) (.+?):(?: |$)/

/** A line Git starts with `error: ` when it refused to do anything. */
const errorLineRe = /^error: /m

/**
 * Split a stash message into the branch it was made on, what it's called
 * and whether Desktop made it.
 */
export function parseStashMessage(message: string) {
  const marker = desktopMarkerRe.exec(message)
  const withoutMarker =
    marker === null ? message : message.slice(0, marker.index)
  const prefix = stashPrefixRe.exec(withoutMarker)

  return {
    branchName: marker?.[1] ?? prefix?.[1] ?? '',
    title: (prefix === null
      ? withoutMarker
      : withoutMarker.slice(prefix[0].length)
    ).trim(),
    isDesktopEntry: marker !== null,
  }
}

/**
 * Every stash entry in the repository, newest first, whoever created it.
 */
export async function getAllStashes(
  repository: Repository
): Promise<ReadonlyArray<IStashListEntry>> {
  const { formatArgs, parse } = createLogParser({
    name: '%gD',
    stashSha: '%H',
    message: '%gs',
    tree: '%T',
    parents: '%P',
    createdAt: '%ct',
  })

  const result = await git(
    ['log', '-g', ...formatArgs, 'refs/stash', '--'],
    repository.path,
    'getAllStashes',
    { successExitCodes: new Set([0, 128]) }
  )

  // No stash yet, or not a repository: either way, nothing to list.
  if (result.exitCode === 128) {
    return []
  }

  return parse(result.stdout).map(entry => ({
    ...parseStashMessage(entry.message),
    name: entry.name,
    stashSha: entry.stashSha,
    message: entry.message,
    tree: entry.tree,
    parents: entry.parents.length > 0 ? entry.parents.split(' ') : [],
    createdAt: new Date(parseInt(entry.createdAt, 10) * 1000),
    files: { kind: StashedChangesLoadStates.NotLoaded },
  }))
}

/** The stash entry with the given commit, which must exist. */
async function getStashBySha(repository: Repository, stashSha: string) {
  const entry = (await getAllStashes(repository)).find(
    e => e.stashSha === stashSha
  )
  if (entry === undefined) {
    throw new Error(`The stash ${stashSha} no longer exists.`)
  }
  return entry
}

/** Every path a change touches, both sides of a rename or copy. */
const getPaths = (file: WorkingDirectoryFileChange) =>
  file.status.kind === AppFileStatusKind.Renamed ||
  file.status.kind === AppFileStatusKind.Copied
    ? [file.status.oldPath, file.path]
    : [file.path]

/**
 * Stash changes under a name of the user's choosing.
 *
 * @param name  What to call the stash; without one Git names it after the
 *              commit it was made on.
 * @param files The changes to stash. Untracked ones are staged first so the
 *              stash takes them along, as Desktop's own stashes do.
 * @param onlyTheseFiles  Stash just `files`, leaving every other change in
 *                        place, rather than everything in the working tree.
 *
 * @returns Whether a stash was created (false when there was nothing to stash).
 */
export async function createNamedStash(
  repository: Repository,
  name: string,
  files: ReadonlyArray<WorkingDirectoryFileChange>,
  onlyTheseFiles: boolean
): Promise<boolean> {
  const untracked = files
    .filter(f => f.status.kind === AppFileStatusKind.Untracked)
    .map(f => f.withIncludeAll(true))
  if (untracked.length > 0) {
    await stageFiles(repository, untracked)
  }

  const message = name.trim()
  const args = ['stash', 'push', ...(message.length > 0 ? ['-m', message] : [])]
  if (onlyTheseFiles) {
    args.push('--', ...files.flatMap(getPaths).map(p => `:(literal)${p}`))
  }

  const result = await git(args, repository.path, 'createNamedStash').catch(
    e => {
      // Git can report 1 even though it created the stash (see
      // createDesktopStashEntry); only `error: ` lines mean it didn't.
      if (
        e instanceof GitError &&
        e.result.exitCode === 1 &&
        !errorLineRe.test(coerceToString(e.result.stderr))
      ) {
        log.info(`[createNamedStash] stash created, but git exited with 1`)
        return e.result
      }
      return Promise.reject(e)
    }
  )

  return coerceToString(result.stdout).trim() !== 'No local changes to save'
}

/** The message a stash gets when renamed, keeping Desktop's marker. */
function getRenamedMessage(entry: IStashListEntry, name: string) {
  const branchName =
    entry.branchName.length > 0 ? entry.branchName : '(no branch)'
  const marker = entry.isDesktopEntry
    ? ` ${createDesktopStashMessage(entry.branchName)}`
    : ''
  return `On ${branchName}: ${name}${marker}`
}

/**
 * Give a stash a new name, keeping its place in the list.
 *
 * Git can't rename a stash, so the stash and every newer one come off the
 * stash list and go back on in the same order, this one with its new
 * message. Their commits are untouched, so nothing in them changes.
 */
export async function renameStash(
  repository: Repository,
  stashSha: string,
  newName: string
): Promise<void> {
  const name = newName.trim()
  if (name.length === 0) {
    throw new Error('A stash needs a name.')
  }

  const entries = await getAllStashes(repository)
  const index = entries.findIndex(e => e.stashSha === stashSha)
  if (index === -1) {
    throw new Error(`The stash ${stashSha} no longer exists.`)
  }
  const newMessage = getRenamedMessage(entries[index], name)

  // Newest first, the order they come off the top of the list in.
  const lifted = entries.slice(0, index + 1)
  const dropped = new Array<IStashListEntry>()

  try {
    for (const entry of lifted) {
      await git(
        ['stash', 'drop', '--quiet', 'refs/stash@{0}'],
        repository.path,
        'renameStash'
      )
      dropped.push(entry)
    }
  } finally {
    // Back on oldest first, so the newest ends up on top again. If dropping
    // failed part way, this puts back what came off, under its old name
    // unless it's the one being renamed.
    for (const entry of [...dropped].reverse()) {
      const message = entry.stashSha === stashSha ? newMessage : entry.message
      try {
        await git(
          ['stash', 'store', '-m', message, entry.stashSha],
          repository.path,
          'renameStash'
        )
      } catch (e) {
        log.error(
          `[renameStash] couldn't put back stash ${entry.stashSha} (${entry.message}); restore it with: git stash store ${entry.stashSha}`,
          e
        )
        throw e
      }
    }
  }
}

/**
 * Apply a stash to the working tree, keeping it (`apply`) or dropping it
 * once applied (`pop`).
 *
 * @returns false when it applied with conflicts. Git then keeps the stash
 *          even for `pop`, so the user can resolve and drop it themselves.
 */
async function applyOrPop(
  repository: Repository,
  stashSha: string,
  command: 'apply' | 'pop'
): Promise<boolean> {
  const entry = await getStashBySha(repository, stashSha)

  const result = await git(
    ['stash', command, '--quiet', entry.name],
    repository.path,
    `${command}Stash`,
    { successExitCodes: new Set([0, 1]) }
  )

  if (result.exitCode === 0) {
    return true
  }

  // Exit code 1 is either a conflict (the stash was applied, with conflict
  // markers) or a refusal, e.g. local changes it would overwrite.
  const stderr = coerceToString(result.stderr)
  if (errorLineRe.test(stderr)) {
    throw new GitError(result, ['stash', command, entry.name], stderr)
  }
  return false
}

/** Apply a stash and keep it. Returns false if it applied with conflicts. */
export const applyStash = (repository: Repository, stashSha: string) =>
  applyOrPop(repository, stashSha, 'apply')

/** Apply a stash and drop it. Returns false if it applied with conflicts. */
export const popStash = (repository: Repository, stashSha: string) =>
  applyOrPop(repository, stashSha, 'pop')

/** Delete a stash for good. */
export async function dropStash(repository: Repository, stashSha: string) {
  const entry = await getStashBySha(repository, stashSha)
  await git(
    ['stash', 'drop', '--quiet', entry.name],
    repository.path,
    'dropStash'
  )
}
