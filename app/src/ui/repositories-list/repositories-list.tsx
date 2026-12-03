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
import { getSubmodulePaths, openSubmodule } from './open-submodule'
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
  getCustomGroupNames,
  getCustomRepositoryGroups,
  getRepositoryGroupOrder,
  isRepositoryGroupCollapsed,
  moveRepositoryGroup,
  moveRepositoryGroupTo,
  onCustomRepositoryGroupsChanged,
  removeRepositoryFromGroup,
  toggleRepositoryGroupCollapsed,
} from '../../lib/custom-repository-groups'
import { getNumber, setNumber } from '../../lib/local-storage'

/** Where the unfiltered repository list was last scrolled to. */
const ScrollTopStorageKey = 'repository-list-scroll-top'

const BlankSlateImage = encodePathAsUrl(__dirname, 'static/empty-no-repo.svg')

interface IRepositoriesListProps {
  readonly selectedRepository: Repositoryish | null
  readonly repositories: ReadonlyArray<Repositoryish>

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
  /** Where a dragged group header would land. */
  readonly groupDropTarget: {
    readonly name: string
    readonly position: 'before' | 'after'
  } | null
  /** The group whose header is being dragged. */
  readonly draggingGroup: string | null
}

/**
 * Height of a row: a 29px band or highlight plus 2px above and below it, so
 * neighbors are 4px apart (see .list-item in _repository-list.scss).
 */
const RowHeight = 33

/**
 * Height of a group header row that is set apart from the group above it:
 * 13px more for a divider with 8px on each side (see .group-gap in
 * _repository-list.scss).
 */
const GroupGapHeaderRowHeight = RowHeight + 13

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
}) =>
  item !== null
    ? RowHeight
    : index.section > 0
    ? GroupGapHeaderRowHeight
    : RowHeight

/** Row heights while filtering: no gaps above headers. */
const getFilteredRowHeight = () => RowHeight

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

/**
 * The list leaves out the Recent group: each repository shows once, in its
 * own group. A constant keeps getRepositoryGroups' memoization working.
 */
const NoRecentRepositories: ReadonlyArray<number> = []

/** Drag data type of a group header being dragged to reorder groups. */
const GroupDragType = 'application/x-repository-group'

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

  /**
   * Empty the collapsed groups, keeping their headers, and count every
   * group's repositories for the collapsed headers. Filtering shows every
   * group in full.
   */
  private collapseGroups = memoizeOne(
    (
      groups: ReadonlyArray<
        IFilterListGroup<IRepositoryListItem, RepositoryListGroup>
      >,
      customGroups: ICustomRepositoryGroups,
      filtering: boolean
    ) => {
      this.groupItemCounts = new Map(
        groups.map(g => [getGroupKey(g.identifier), g.items.length])
      )
      if (filtering) {
        return groups
      }
      return groups.map(g => {
        const id = g.identifier
        const name =
          id.kind === 'custom'
            ? id.name
            : id.kind === 'default'
            ? DefaultRepositoryGroupName
            : null
        return name !== null && isRepositoryGroupCollapsed(customGroups, name)
          ? { ...g, items: [], keepWhenEmpty: true }
          : g
      })
    }
  )

  /** The group whose header is being dragged, if any. */
  private draggedGroup: string | null = null

  /** The group the user just expanded, whose rows fade in until `until`. */
  private justExpanded: { name: string; until: number } | null = null

  /** Repository count per group key, for collapsed headers. */
  private groupItemCounts: ReadonlyMap<string, number> = new Map()

  /** Key of the topmost group, which gets no gap above it. Set in render. */
  private firstGroupKey: string | null = null

  /**
   * Where the unfiltered list was scrolled to when last shown, so it opens
   * there again rather than at the top. Read once, as the list only takes
   * it when first shown.
   */
  private readonly initialScrollTop =
    this.props.filterText.length === 0
      ? getNumber(ScrollTopStorageKey)
      : undefined

  /** The list's root, marked `scrolled` once its rows have moved up. */
  private readonly listRef = React.createRef<HTMLDivElement>()

  private unsubscribeCustomGroups: (() => void) | null = null
  private unsubscribeSubmoduleParents: (() => void) | null = null

  public constructor(props: IRepositoriesListProps) {
    super(props)

    this.state = {
      newRepositoryMenuExpanded: false,
      selectedItem: null,
      customGroups: getCustomRepositoryGroups(),
      submoduleParents: getSubmoduleParents(),
      groupDropTarget: null,
      draggingGroup: null,
    }
  }

  public componentDidMount() {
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
        entering={this.isInJustExpandedGroup(repository)}
      />
    )
  }

  /** Whether a repository belongs to the group the user just expanded. */
  private isInJustExpandedGroup(repository: Repositoryish) {
    const expanded = this.justExpanded
    if (expanded === null || Date.now() > expanded.until) {
      return false
    }
    return (
      (this.getCurrentCustomGroup(repository) ?? DefaultRepositoryGroupName) ===
      expanded.name
    )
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

    if (
      this.props.filterText.length === 0 &&
      (group.kind === 'custom' || group.kind === 'default')
    ) {
      return this.renderUserGroupHeader(group, label, key, gap)
    }

    return (
      <TooltippedContent
        key={key}
        className={
          'filter-list-group-header' +
          (group.kind === 'custom' ? ' custom-group-header' : '') +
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

  /**
   * The header of a custom group or Default: click it to collapse or expand
   * the group, drag it onto another header (or use the context menu) to
   * reorder.
   */
  private renderUserGroupHeader(
    group: RepositoryListGroup & { kind: 'custom' | 'default' },
    label: string,
    key: string,
    gap: string
  ) {
    const { customGroups, groupDropTarget, draggingGroup } = this.state
    const name =
      group.kind === 'custom' ? group.name : DefaultRepositoryGroupName
    const collapsed = isRepositoryGroupCollapsed(customGroups, name)
    const count = this.groupItemCounts.get(key) ?? 0
    const drop =
      groupDropTarget !== null && groupDropTarget.name === name
        ? ` drop-${groupDropTarget.position}`
        : ''

    return (
      <div
        key={key}
        className={
          'filter-list-group-header repository-group-header' +
          (group.kind === 'custom'
            ? ' custom-group-header'
            : ' default-group-header') +
          (collapsed ? ' collapsed' : '') +
          (draggingGroup === name ? ' dragging' : '') +
          drop +
          gap
        }
        data-group={name}
        draggable={true}
        onContextMenu={this.onGroupHeaderContextMenu}
        onDragStart={this.onGroupDragStart}
        onDragOver={this.onGroupDragOver}
        onDragLeave={this.onGroupDragLeave}
        onDrop={this.onGroupDrop}
        onDragEnd={this.onGroupDragEnd}
      >
        <button
          className="group-toggle"
          tabIndex={-1}
          aria-expanded={!collapsed}
          data-group={name}
          onClick={this.onGroupToggleClick}
        >
          <TooltippedContent
            className="custom-group-label"
            tooltip={label}
            onlyWhenOverflowed={true}
            tagName="span"
          >
            {label}
          </TooltippedContent>
          {collapsed && <span className="group-count">{count}</span>}
          {/* One chevron, rotated when collapsed, so it can animate. */}
          <Octicon className="group-chevron" symbol={octicons.chevronDown} />
        </button>
      </div>
    )
  }

  private onGroupToggleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    const name = event.currentTarget.dataset.group
    if (name !== undefined) {
      this.noteToggle(name)
      toggleRepositoryGroupCollapsed(name)
    }
  }

  /** Before a group is toggled: if it's about to expand, fade its rows in. */
  private noteToggle(name: string) {
    if (isRepositoryGroupCollapsed(this.state.customGroups, name)) {
      this.justExpanded = { name, until: Date.now() + 400 }
    }
  }

  private onGroupDragStart = (event: React.DragEvent<HTMLDivElement>) => {
    const name = event.currentTarget.dataset.group
    if (name === undefined) {
      return
    }
    this.draggedGroup = name
    this.setState({ draggingGroup: name })
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(GroupDragType, name)
  }

  private onGroupDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    const name = event.currentTarget.dataset.group
    if (this.draggedGroup === null || name === undefined) {
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'

    // The upper half of a header drops before its group, the lower half after.
    const rect = event.currentTarget.getBoundingClientRect()
    const position =
      event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    const current = this.state.groupDropTarget
    if (current?.name !== name || current.position !== position) {
      this.setState({ groupDropTarget: { name, position } })
    }
  }

  private onGroupDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    const related = event.relatedTarget
    if (related instanceof Node && event.currentTarget.contains(related)) {
      return
    }
    if (
      this.state.groupDropTarget?.name === event.currentTarget.dataset.group
    ) {
      this.setState({ groupDropTarget: null })
    }
  }

  private onGroupDrop = (event: React.DragEvent<HTMLDivElement>) => {
    const target = this.state.groupDropTarget
    const dragged = this.draggedGroup
    if (dragged === null || target === null) {
      return
    }
    event.preventDefault()
    moveRepositoryGroupTo(dragged, target.name, target.position)
    this.onGroupDragEnd()
  }

  private onGroupDragEnd = () => {
    this.draggedGroup = null
    if (
      this.state.groupDropTarget !== null ||
      this.state.draggingGroup !== null
    ) {
      this.setState({ groupDropTarget: null, draggingGroup: null })
    }
  }

  private onGroupHeaderContextMenu = (event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const name = event.currentTarget.dataset.group
    if (name === undefined) {
      return
    }
    const { customGroups } = this.state
    const order = getRepositoryGroupOrder(customGroups)
    const index = order.indexOf(name)
    const collapsed = isRepositoryGroupCollapsed(customGroups, name)
    const isDefault = name === DefaultRepositoryGroupName

    const items: IMenuItem[] = [
      {
        label: collapsed
          ? __DARWIN__
            ? 'Expand Group'
            : 'Expand group'
          : __DARWIN__
          ? 'Collapse Group'
          : 'Collapse group',
        action: () => {
          this.noteToggle(name)
          toggleRepositoryGroupCollapsed(name)
        },
      },
      {
        label: __DARWIN__ ? 'Move Group Up' : 'Move group up',
        enabled: index > 0,
        action: () => moveRepositoryGroup(name, -1),
      },
      {
        label: __DARWIN__ ? 'Move Group Down' : 'Move group down',
        enabled: index !== -1 && index < order.length - 1,
        action: () => moveRepositoryGroup(name, 1),
      },
    ]

    if (!isDefault) {
      items.push(
        { type: 'separator' },
        {
          label: __DARWIN__ ? 'Rename Group…' : 'Rename group…',
          action: () =>
            this.props.dispatcher.showPopup({
              type: PopupType.RepositoryGroupName,
              repository: null,
              groupName: name,
            }),
        },
        {
          label: __DARWIN__ ? 'Delete Group' : 'Delete group',
          action: () => deleteCustomRepositoryGroup(name),
        }
      )
    }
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
      customGroups: getCustomGroupNames(this.state.customGroups),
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
      NoRecentRepositories,
      this.props.accounts,
      this.state.customGroups,
      this.state.submoduleParents
    )
    this.firstGroupKey =
      groups.length > 0 ? getGroupKey(groups[0].identifier) : null
    const shownGroups = this.collapseGroups(
      groups,
      this.state.customGroups,
      this.props.filterText.length > 0
    )

    // So there's two types of selection at play here. There's the repository
    // selection for the whole app and then there's the keyboard selection in
    // the list itself. If the user has selected a repository using keyboard
    // navigation we want to honor that selection. If the user hasn't selected a
    // repository yet we'll select the repository currently selected in the app.
    const selectedItem =
      this.state.selectedItem ??
      this.getSelectedListItem(groups, this.getListedSelection())

    return (
      <div className="repository-list" ref={this.listRef}>
        <SectionFilterList<IRepositoryListItem, RepositoryListGroup>
          rowHeight={
            this.props.filterText.length === 0
              ? getUnfilteredRowHeight
              : getFilteredRowHeight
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
          groups={shownGroups}
          invalidationProps={{
            repositories: this.props.repositories,
            filterText: this.props.filterText,
            accounts: this.props.accounts,
            customGroups: this.state.customGroups,
            submoduleParents: this.state.submoduleParents,
            groupDropTarget: this.state.groupDropTarget,
            draggingGroup: this.state.draggingGroup,
          }}
          onItemContextMenu={this.onItemContextMenu}
          getGroupAriaLabel={this.getGroupAriaLabelGetter(shownGroups)}
          getItemAriaLabel={this.getItemAriaLabel}
          onSelectionChanged={this.onSelectionChanged}
          initialScrollTop={this.initialScrollTop}
          onScroll={this.onListScroll}
        />
      </div>
    )
  }

  private onListScroll = (scrollTop: number) => {
    // Set on the element, not in state: scrolling shouldn't re-render.
    this.listRef.current?.classList.toggle('scrolled', scrollTop > 0)

    // A filtered list is a different list: its position isn't kept.
    if (this.props.filterText.length === 0) {
      setNumber(ScrollTopStorageKey, Math.round(scrollTop))
    }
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
