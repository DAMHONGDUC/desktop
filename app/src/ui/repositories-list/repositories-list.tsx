import * as React from 'react'

import { commitGrammar, RepositoryListItem } from './repository-list-item'
import {
  groupRepositories,
  IRepositoryListItem,
  Repositoryish,
  RepositoryListGroup,
  getGroupKey,
} from './group-repositories'
import { IFilterListGroup } from '../lib/filter-list'
import { IMatches } from '../../lib/fuzzy-find'
import { ILocalRepositoryState, Repository } from '../../models/repository'
import { Account } from '../../models/account'
import { Dispatcher } from '../dispatcher'
import { Button } from '../lib/button'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'
import { showContextualMenu } from '../../lib/menu-item'
import { IMenuItem } from '../../lib/menu-item'
import { PopupType } from '../../models/popup'
import { encodePathAsUrl } from '../../lib/path'
import { TooltippedContent } from '../lib/tooltipped-content'
import memoizeOne from 'memoize-one'
import {
  getSubmodulePaths,
  openSubmodule,
  readConfiguredSubmodulePaths,
} from './open-submodule'
import {
  SubmoduleParents,
  findSubmoduleParent,
  getSubmoduleParents,
  onSubmoduleParentsChanged,
} from '../../lib/submodule-repositories'
import { KeyboardShortcut } from '../keyboard-shortcut/keyboard-shortcut'
import { generateRepositoryListContextMenu } from '../repositories-list/repository-list-item-context-menu'
import { SectionFilterList } from '../lib/section-filter-list'
import { assertNever } from '../../lib/fatal-error'
import { IAheadBehind } from '../../models/branch'
import {
  ICustomRepositoryGroups,
  DefaultRepositoryGroupName,
  addRepositoryToGroup,
  deleteCustomRepositoryGroup,
  getCustomRepositoryGroups,
  moveCustomRepositoryGroup,
  onCustomRepositoryGroupsChanged,
  removeRepositoryFromGroup,
} from '../../lib/custom-repository-groups'

const BlankSlateImage = encodePathAsUrl(__dirname, 'static/empty-no-repo.svg')

interface IRepositoriesListProps {
  readonly selectedRepository: Repositoryish | null
  readonly repositories: ReadonlyArray<Repositoryish>
  readonly recentRepositories: ReadonlyArray<number>

  /** A cache of the latest repository state values, keyed by the repository id */
  readonly localRepositoryStateLookup: ReadonlyMap<
    number,
    ILocalRepositoryState
  >

  /** Called when a repository has been selected. */
  readonly onSelectionChanged: (repository: Repositoryish) => void

  /** Whether the user has enabled the setting to confirm removing a repository from the app */
  readonly askForConfirmationOnRemoveRepository: boolean

  /** Called when the repository should be removed. */
  readonly onRemoveRepository: (repository: Repositoryish) => void

  /** Called when the repository should be shown in Finder/Explorer/File Manager. */
  readonly onShowRepository: (repository: Repositoryish) => void

  /** Called when the repository should be opened on GitHub in the default web browser. */
  readonly onViewOnGitHub: (repository: Repositoryish) => void

  /** Called when the repository should be shown in the shell. */
  readonly onOpenInShell: (repository: Repositoryish) => void

  /** Called when the repository should be opened in an external editor */
  readonly onOpenInExternalEditor: (repository: Repositoryish) => void

  /** The current external editor selected by the user */
  readonly externalEditorLabel?: string

  /** The label for the user's preferred shell. */
  readonly shellLabel?: string

  /** The callback to fire when the filter text has changed */
  readonly onFilterTextChanged: (text: string) => void

  /** The text entered by the user to filter their repository list */
  readonly filterText: string

  /** The signed-in accounts, used to offer repository account choices. */
  readonly accounts: ReadonlyArray<Account>

  /** Called when the repository should be assigned to another account. */
  readonly onChangeRepositoryAccount: (
    repository: Repository,
    login: string
  ) => void

  /** Called when the repository's settings should be shown. */
  readonly onShowRepositorySettings: (repository: Repository) => void

  readonly dispatcher: Dispatcher
}

interface IRepositoriesListState {
  readonly newRepositoryMenuExpanded: boolean
  readonly selectedItem: IRepositoryListItem | null
  readonly customGroups: ICustomRepositoryGroups
  readonly submoduleParents: SubmoduleParents
  /** Configured submodule paths per repository id, for the submodule badge. */
  readonly submodulesByRepository: ReadonlyMap<number, ReadonlyArray<string>>
}

const RowHeight = 29

/**
 * Height of a group header row that is set apart from the group above it:
 * a 16px gap plus the RowHeight band (see .group-gap in _repository-list.scss).
 */
const GroupGapHeaderRowHeight = 45

/**
 * Row heights when the list isn't filtered: every header except the first
 * section's gets a gap above it. Unfiltered, sections map 1:1 to groups.
 */
const getUnfilteredRowHeight = ({
  index,
  item,
}: {
  readonly index: { readonly section: number }
  readonly item: IRepositoryListItem | null
}) => (item === null && index.section > 0 ? GroupGapHeaderRowHeight : RowHeight)

/**
 * Iterate over all groups until a list item is found that matches
 * the id of the provided repository.
 */
function findMatchingListItem(
  groups: ReadonlyArray<
    IFilterListGroup<IRepositoryListItem, RepositoryListGroup>
  >,
  selectedRepository: Repositoryish | null
) {
  if (selectedRepository !== null) {
    for (const group of groups) {
      for (const item of group.items) {
        if (item.repository.id === selectedRepository.id) {
          return item
        }
      }
    }
  }

  return null
}

/** The list of user-added repositories. */
export class RepositoriesList extends React.Component<
  IRepositoriesListProps,
  IRepositoriesListState
> {
  /**
   * A memoized function for grouping repositories for display
   * in the FilterList. The groups will not be recomputed while the repositories,
   * local state, recent repositories, and accounts have the same references.
   */
  private getRepositoryGroups = memoizeOne(
    (
      repositories: ReadonlyArray<Repositoryish> | null,
      localRepositoryStateLookup: ReadonlyMap<number, ILocalRepositoryState>,
      recentRepositories: ReadonlyArray<number>,
      accounts: ReadonlyArray<Account>,
      customGroups: ICustomRepositoryGroups,
      submoduleParents: SubmoduleParents
    ) =>
      repositories === null
        ? []
        : groupRepositories(
            // Submodules opened from their parent stay out of the list.
            repositories.filter(
              r =>
                findSubmoduleParent(r, repositories, submoduleParents) === null
            ),
            localRepositoryStateLookup,
            recentRepositories,
            accounts,
            customGroups,
            // Repositories not in a custom group all go into Default.
            false
          )
  )

  /**
   * A memoized function for finding the selected list item based
   * on an IAPIRepository instance. The selected item will not be
   * recomputed as long as the provided list of repositories and
   * the selected data object is equal to the last time the method
   * was called (reference equality).
   *
   * See findMatchingListItem for more details.
   */
  private getSelectedListItem = memoizeOne(findMatchingListItem)

  /** Key of the topmost group, which gets no gap above it. Set in render. */
  private firstGroupKey: string | null = null

  private unsubscribeCustomGroups: (() => void) | null = null
  private unsubscribeSubmoduleParents: (() => void) | null = null

  public constructor(props: IRepositoriesListProps) {
    super(props)

    this.state = {
      newRepositoryMenuExpanded: false,
      selectedItem: null,
      customGroups: getCustomRepositoryGroups(),
      submoduleParents: getSubmoduleParents(),
      submodulesByRepository: new Map(),
    }
  }

  /** Read every repository's .gitmodules for the submodule badges. */
  private async loadSubmodules() {
    const repositories = this.props.repositories
    const entries = await Promise.all(
      repositories.map(
        async r => [r.id, await readConfiguredSubmodulePaths(r)] as const
      )
    )
    // Ignore a result that a newer repository list has superseded.
    if (repositories !== this.props.repositories) {
      return
    }
    this.setState({
      submodulesByRepository: new Map(
        entries.filter(([, paths]) => paths.length > 0)
      ),
    })
  }

  public componentDidUpdate(prevProps: IRepositoriesListProps) {
    if (prevProps.repositories !== this.props.repositories) {
      this.loadSubmodules()
    }
  }

  public componentDidMount() {
    this.loadSubmodules()
    this.unsubscribeCustomGroups = onCustomRepositoryGroupsChanged(() =>
      this.setState({ customGroups: getCustomRepositoryGroups() })
    )
    this.unsubscribeSubmoduleParents = onSubmoduleParentsChanged(() =>
      this.setState({ submoduleParents: getSubmoduleParents() })
    )
  }

  public componentWillUnmount() {
    this.unsubscribeCustomGroups?.()
    this.unsubscribeCustomGroups = null
    this.unsubscribeSubmoduleParents?.()
    this.unsubscribeSubmoduleParents = null
  }

  private renderItem = (item: IRepositoryListItem, matches: IMatches) => {
    const repository = item.repository
    return (
      <RepositoryListItem
        key={repository.id}
        repository={repository}
        needsDisambiguation={item.needsDisambiguation}
        matches={matches}
        aheadBehind={item.aheadBehind}
        changedFilesCount={item.changedFilesCount}
        submodulePaths={this.state.submodulesByRepository.get(repository.id)}
        onSubmoduleBadgeClick={this.onSubmoduleBadgeClick}
      />
    )
  }

  /**
   * Menu of a repository's submodules from its badge. Submodules that aren't
   * initialized are listed but disabled, as there's nothing to open yet.
   */
  private onSubmoduleBadgeClick = async (repository: Repository) => {
    const configured = this.state.submodulesByRepository.get(repository.id)
    if (configured === undefined) {
      return
    }
    const initialized = new Set(await getSubmodulePaths(repository))
    const items: IMenuItem[] = configured.map(path => ({
      label: initialized.has(path) ? path : `${path} (not initialized)`,
      enabled: initialized.has(path),
      action: () => this.onOpenSubmodule(repository, path),
    }))
    showContextualMenu(items)
  }

  private getAheadBehindTooltip = (aheadBehind: IAheadBehind | null) => {
    if (aheadBehind === null) {
      return null
    }

    const { ahead, behind } = aheadBehind

    if (behind === 0 && ahead === 0) {
      return null
    }

    return (
      'The currently checked out branch is' +
      (behind ? ` ${commitGrammar(behind)} behind ` : '') +
      (behind && ahead ? 'and' : '') +
      (ahead ? ` ${commitGrammar(ahead)} ahead of ` : '') +
      'its tracked branch.'
    )
  }

  private renderRowFocusTooltip = (
    item: IRepositoryListItem
  ): JSX.Element | string | null => {
    const { repository, aheadBehind, changedFilesCount } = item
    const gitHubRepo =
      repository instanceof Repository ? repository.gitHubRepository : null
    const alias = repository instanceof Repository ? repository.alias : null
    const realName = gitHubRepo ? gitHubRepo.fullName : repository.name
    const aheadBehindTooltip = this.getAheadBehindTooltip(aheadBehind)
    const hasChanges = changedFilesCount > 0
    const uncommittedChangesTooltip = hasChanges
      ? `There are uncommitted changes in this repository.`
      : null

    const ahead = aheadBehind?.ahead ?? 0
    const behind = aheadBehind?.behind ?? 0

    return (
      <div className="repository-list-item-tooltip list-item-tooltip">
        <div>
          <div className="label">Full Name: </div>
          {realName}
          {alias && <> ({alias})</>}
        </div>
        <div>
          <div className="label">Path: </div>
          {repository.path}
        </div>
        {aheadBehindTooltip && (
          <div>
            <div className="label">
              <div className="ahead-behind">
                {ahead > 0 && <Octicon symbol={octicons.arrowUp} />}
                {behind > 0 && <Octicon symbol={octicons.arrowDown} />}
              </div>
            </div>
            {aheadBehindTooltip}
          </div>
        )}
        {uncommittedChangesTooltip && (
          <div>
            <div className="label">
              <span className="change-indicator-wrapper">
                <Octicon symbol={octicons.dotFill} />
              </span>
            </div>
            {uncommittedChangesTooltip}
          </div>
        )}
      </div>
    )
  }

  private getGroupLabel(group: RepositoryListGroup) {
    const { kind } = group
    const qualifier =
      kind === 'recent' ||
      kind === 'custom' ||
      kind === 'default' ||
      group.accountLogin === undefined
        ? ''
        : ` \u2014 ${
            group.accountLogin === null
              ? 'Unassociated'
              : `@${group.accountLogin}`
          }`
    if (kind === 'enterprise') {
      return group.host + qualifier
    } else if (kind === 'other') {
      return 'Other' + qualifier
    } else if (kind === 'dotcom') {
      return group.owner.login + qualifier
    } else if (kind === 'recent') {
      return 'Recent'
    } else if (kind === 'custom') {
      return group.name
    } else if (kind === 'default') {
      return DefaultRepositoryGroupName
    } else {
      assertNever(kind, `Unknown repository group kind ${kind}`)
    }
  }

  private renderGroupHeader = (group: RepositoryListGroup) => {
    const label = this.getGroupLabel(group)
    const key = getGroupKey(group)
    // Every group but the first gets a gap above its header. Gaps are dropped
    // while filtering, as sections no longer map 1:1 to groups.
    const gap =
      this.props.filterText.length === 0 && key !== this.firstGroupKey
        ? ' group-gap'
        : ''

    if (group.kind === 'custom') {
      // Custom groups get an accent-tinted band (see _repository-list.scss);
      // right-click opens the group menu.
      return (
        <div
          key={key}
          className={'filter-list-group-header custom-group-header' + gap}
          onContextMenu={this.onCustomGroupHeaderContextMenu(group.name)}
        >
          <TooltippedContent
            className="custom-group-label"
            tooltip={label}
            onlyWhenOverflowed={true}
            tagName="div"
          >
            {label}
          </TooltippedContent>
        </div>
      )
    }

    return (
      <TooltippedContent
        key={key}
        className={
          'filter-list-group-header' +
          (group.kind === 'default' ? ' default-group-header' : '') +
          gap
        }
        tooltip={label}
        onlyWhenOverflowed={true}
        tagName="div"
      >
        {label}
      </TooltippedContent>
    )
  }

  private onCustomGroupHeaderContextMenu =
    (name: string) => (event: React.MouseEvent<HTMLElement>) => {
      event.preventDefault()
      event.stopPropagation()
      const { groups } = this.state.customGroups
      const index = groups.indexOf(name)
      const items: IMenuItem[] = [
        {
          label: __DARWIN__ ? 'Rename Group…' : 'Rename group…',
          action: () =>
            this.props.dispatcher.showPopup({
              type: PopupType.RepositoryGroupName,
              repository: null,
              groupName: name,
            }),
        },
        { type: 'separator' },
        {
          label: __DARWIN__ ? 'Move Group Up' : 'Move group up',
          enabled: index > 0,
          action: () => moveCustomRepositoryGroup(name, -1),
        },
        {
          label: __DARWIN__ ? 'Move Group Down' : 'Move group down',
          enabled: index !== -1 && index < groups.length - 1,
          action: () => moveCustomRepositoryGroup(name, 1),
        },
        { type: 'separator' },
        {
          label: __DARWIN__ ? 'Delete Group' : 'Delete group',
          action: () => deleteCustomRepositoryGroup(name),
        },
      ]
      showContextualMenu(items)
    }

  private onMoveToCustomGroup = (repository: Repository, group: string) =>
    addRepositoryToGroup(group, repository.id)

  private onNewCustomGroup = (repository: Repository) =>
    this.props.dispatcher.showPopup({
      type: PopupType.RepositoryGroupName,
      repository,
      groupName: null,
    })

  private onRemoveFromCustomGroup = (repository: Repository) =>
    removeRepositoryFromGroup(repository.id)

  private onItemClick = (item: IRepositoryListItem) => {
    const hasIndicator =
      item.changedFilesCount > 0 ||
      (item.aheadBehind !== null
        ? item.aheadBehind.ahead > 0 || item.aheadBehind.behind > 0
        : false)
    this.props.dispatcher.recordRepoClicked(hasIndicator)
    this.props.onSelectionChanged(item.repository)
  }

  private onItemContextMenu = async (
    item: IRepositoryListItem,
    event: React.MouseEvent<HTMLDivElement>
  ) => {
    event.preventDefault()

    const submodulePaths = await getSubmodulePaths(item.repository)

    const items = generateRepositoryListContextMenu({
      onRemoveRepository: this.props.onRemoveRepository,
      onShowRepository: this.props.onShowRepository,
      onOpenInShell: this.props.onOpenInShell,
      onOpenInExternalEditor: this.props.onOpenInExternalEditor,
      askForConfirmationOnRemoveRepository:
        this.props.askForConfirmationOnRemoveRepository,
      accounts: this.props.accounts,
      onChangeRepositoryAccount: this.props.onChangeRepositoryAccount,
      onShowRepositorySettings: this.props.onShowRepositorySettings,
      externalEditorLabel: this.props.externalEditorLabel,
      onChangeRepositoryAlias: this.onChangeRepositoryAlias,
      onRemoveRepositoryAlias: this.onRemoveRepositoryAlias,
      onViewOnGitHub: this.props.onViewOnGitHub,
      onCreateWorktree: this.onCreateWorktree,
      onShowWorktrees: this.onShowWorktrees,
      repository: item.repository,
      shellLabel: this.props.shellLabel,
      customGroups: this.state.customGroups.groups,
      currentCustomGroup: this.getCurrentCustomGroup(item.repository),
      onMoveToCustomGroup: this.onMoveToCustomGroup,
      onNewCustomGroup: this.onNewCustomGroup,
      onRemoveFromCustomGroup: this.onRemoveFromCustomGroup,
      submodulePaths,
      onOpenSubmodule: this.onOpenSubmodule,
    })

    showContextualMenu(items)
  }

  private onOpenSubmodule = (parent: Repository, submodulePath: string) =>
    openSubmodule(
      this.props.dispatcher,
      parent,
      submodulePath,
      this.props.repositories
    )

  private getCurrentCustomGroup(repository: Repositoryish) {
    const { groups, assignments } = this.state.customGroups
    const name =
      repository instanceof Repository ? assignments[repository.id] : undefined
    return name !== undefined && groups.includes(name) ? name : undefined
  }

  private getItemAriaLabel = (item: IRepositoryListItem) => item.repository.name
  private getGroupAriaLabelGetter =
    (
      groups: ReadonlyArray<
        IFilterListGroup<IRepositoryListItem, RepositoryListGroup>
      >
    ) =>
    (group: number) =>
      this.getGroupLabel(groups[group].identifier)

  public render() {
    const groups = this.getRepositoryGroups(
      this.props.repositories,
      this.props.localRepositoryStateLookup,
      this.props.recentRepositories,
      this.props.accounts,
      this.state.customGroups,
      this.state.submoduleParents
    )
    this.firstGroupKey =
      groups.length > 0 ? getGroupKey(groups[0].identifier) : null

    // So there's two types of selection at play here. There's the repository
    // selection for the whole app and then there's the keyboard selection in
    // the list itself. If the user has selected a repository using keyboard
    // navigation we want to honor that selection. If the user hasn't selected a
    // repository yet we'll select the repository currently selected in the app.
    const selectedItem =
      this.state.selectedItem ??
      this.getSelectedListItem(groups, this.getListedSelection())

    return (
      <div className="repository-list">
        <SectionFilterList<IRepositoryListItem, RepositoryListGroup>
          rowHeight={
            this.props.filterText.length === 0
              ? getUnfilteredRowHeight
              : RowHeight
          }
          selectedItem={selectedItem}
          filterText={this.props.filterText}
          onFilterTextChanged={this.props.onFilterTextChanged}
          renderItem={this.renderItem}
          renderRowFocusTooltip={this.renderRowFocusTooltip}
          renderGroupHeader={this.renderGroupHeader}
          onItemClick={this.onItemClick}
          renderPostFilter={this.renderPostFilter}
          renderNoItems={this.renderNoItems}
          groups={groups}
          invalidationProps={{
            repositories: this.props.repositories,
            filterText: this.props.filterText,
            accounts: this.props.accounts,
            customGroups: this.state.customGroups,
            submoduleParents: this.state.submoduleParents,
            submodulesByRepository: this.state.submodulesByRepository,
          }}
          onItemContextMenu={this.onItemContextMenu}
          getGroupAriaLabel={this.getGroupAriaLabelGetter(groups)}
          getItemAriaLabel={this.getItemAriaLabel}
          onSelectionChanged={this.onSelectionChanged}
        />
      </div>
    )
  }

  /**
   * The repository to mark as selected in the list. A submodule opened from
   * its parent isn't listed, so its top-level parent is marked instead.
   */
  private getListedSelection(): Repositoryish | null {
    const { selectedRepository, repositories } = this.props
    const { submoduleParents } = this.state
    let current = selectedRepository
    const seen = new Set<number>()
    while (current !== null && !seen.has(current.id)) {
      seen.add(current.id)
      const parent = findSubmoduleParent(
        current,
        repositories,
        submoduleParents
      )
      if (parent === null) {
        break
      }
      current = parent
    }
    return current
  }

  private onSelectionChanged = (selectedItem: IRepositoryListItem | null) => {
    this.setState({ selectedItem })
  }

  private renderPostFilter = () => {
    return (
      <Button
        className="new-repository-button"
        onClick={this.onNewRepositoryButtonClick}
        ariaExpanded={this.state.newRepositoryMenuExpanded}
        onKeyDown={this.onNewRepositoryButtonKeyDown}
      >
        Add
        <Octicon symbol={octicons.triangleDown} />
      </Button>
    )
  }

  private onNewRepositoryButtonKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (event.key === 'ArrowDown') {
      this.onNewRepositoryButtonClick()
    }
  }

  private renderNoItems = () => {
    return (
      <div className="no-items no-results-found">
        <img src={BlankSlateImage} className="blankslate-image" alt="" />
        <div className="title">Sorry, I can't find that repository</div>

        <div className="protip">
          ProTip! Press{' '}
          <div className="kbd-shortcut">
            <KeyboardShortcut darwinKeys={['⌘', 'O']} keys={['Ctrl', 'O']} />
          </div>{' '}
          to quickly add a local repository, and{' '}
          <div className="kbd-shortcut">
            <KeyboardShortcut
              darwinKeys={['⇧', '⌘', 'O']}
              keys={['Ctrl', 'Shift', 'O']}
            />
          </div>{' '}
          to clone from anywhere within the app
        </div>
      </div>
    )
  }

  private onNewRepositoryButtonClick = () => {
    const items: IMenuItem[] = [
      {
        label: __DARWIN__ ? 'Clone Repository…' : 'Clone repository…',
        action: this.onCloneRepository,
      },
      {
        label: __DARWIN__ ? 'Create New Repository…' : 'Create new repository…',
        action: this.onCreateNewRepository,
      },
      {
        label: __DARWIN__
          ? 'Add Existing Repository…'
          : 'Add existing repository…',
        action: this.onAddExistingRepository,
      },
    ]

    this.setState({ newRepositoryMenuExpanded: true })
    showContextualMenu(items).then(() => {
      this.setState({ newRepositoryMenuExpanded: false })
    })
  }

  private onCloneRepository = () => {
    this.props.dispatcher.showPopup({
      type: PopupType.CloneRepository,
      initialURL: null,
    })
  }

  private onAddExistingRepository = () => {
    this.props.dispatcher.showPopup({ type: PopupType.AddRepository })
  }

  private onCreateNewRepository = () => {
    this.props.dispatcher.showPopup({ type: PopupType.CreateRepository })
  }

  private onChangeRepositoryAlias = (repository: Repository) => {
    this.props.dispatcher.showPopup({
      type: PopupType.ChangeRepositoryAlias,
      repository,
    })
  }

  private onRemoveRepositoryAlias = (repository: Repository) => {
    this.props.dispatcher.changeRepositoryAlias(repository, null)
  }

  private onCreateWorktree = (repository: Repository) => {
    this.props.dispatcher.showPopup({
      type: PopupType.AddWorktree,
      repository,
    })
  }

  private onShowWorktrees = (repository: Repository) => {
    this.props.dispatcher.selectRepository(repository)
    this.props.dispatcher.showWorktreesFoldout()
  }
}
