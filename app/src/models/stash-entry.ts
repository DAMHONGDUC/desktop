import { CommittedFileChange } from './status'

export interface IStashEntry {
  /** The fully qualified name of the entry i.e., `refs/stash@{0}` */
  readonly name: string

  /** The name of the branch at the time the entry was created. */
  readonly branchName: string

  /** The SHA of the commit object created as a result of stashing. */
  readonly stashSha: string

  /** The list of files this stash touches */
  readonly files: StashedFileChanges

  readonly tree: string
  readonly parents: ReadonlyArray<string>
}

/**
 * Any stash entry in a repository, created by Desktop or not, as the stash
 * manager lists it.
 */
export interface IStashListEntry extends IStashEntry {
  /**
   * What the stash is called: its message without Git's `On <branch>: `
   * prefix or Desktop's marker. Empty for a Desktop stash never renamed.
   */
  readonly title: string

  /** The full message, as Git stores it in the stash's reflog. */
  readonly message: string

  /** When the stash was created. */
  readonly createdAt: Date

  /** Whether Desktop created it, e.g. when switching branches. */
  readonly isDesktopEntry: boolean
}

/** Whether file changes for a stash entry are loaded or not */
export enum StashedChangesLoadStates {
  NotLoaded = 'NotLoaded',
  Loading = 'Loading',
  Loaded = 'Loaded',
}

/**
 * The status of stashed file changes
 *
 * When the status us `Loaded` all the files associated
 * with the stash are made available.
 */
export type StashedFileChanges =
  | {
      readonly kind:
        | StashedChangesLoadStates.NotLoaded
        | StashedChangesLoadStates.Loading
    }
  | {
      readonly kind: StashedChangesLoadStates.Loaded
      readonly files: ReadonlyArray<CommittedFileChange>
    }

export type StashCallback = (stashEntry: IStashEntry) => Promise<void>
