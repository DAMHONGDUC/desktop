import * as React from 'react'
import * as Path from 'path'
import classNames from 'classnames'
import { Dispatcher } from '../dispatcher'
import * as octicons from '../octicons/octicons.generated'
import { Repository } from '../../models/repository'
import { ToolbarDropdown, DropdownState } from './dropdown'
import { PopupResizeHandle } from './popup-resize-handle'
import {
  getSubmoduleStatuses,
  ISubmoduleStatus,
  SubmoduleState,
} from '../../lib/git/submodule'
import { openSubmodule } from '../repositories-list/open-submodule'
import { Repositoryish } from '../repositories-list/group-repositories'

interface ISubmodulesDropdownProps {
  readonly dispatcher: Dispatcher
  readonly repository: Repository
  readonly repositories: ReadonlyArray<Repositoryish>
  /**
   * Changes whenever the repository's status is refreshed, so the
   * submodule states are read again.
   */
  readonly refreshKey: unknown
  readonly enableFocusTrap: boolean
  /** The open foldout's width, dragged by its left edge. */
  readonly foldoutWidth: number
}

interface ISubmodulesDropdownState {
  readonly submodules: ReadonlyArray<ISubmoduleStatus>
  readonly dropdownState: DropdownState
}

const StateLabels: Record<SubmoduleState, string> = {
  clean: 'Up to date',
  modified: 'Commit changed',
  uninitialized: 'Not initialized',
  conflict: 'Conflict',
}

const shortSha = (sha: string) => sha.slice(0, 7)

/**
 * The toolbar's Submodules button, as in Fork: shown only for a repository
 * with submodules, it lists each one with its state and commit, and opens
 * one without adding it to the repository list.
 */
export class SubmodulesDropdown extends React.Component<
  ISubmodulesDropdownProps,
  ISubmodulesDropdownState
> {
  private loadId = 0

  public constructor(props: ISubmodulesDropdownProps) {
    super(props)
    this.state = { submodules: [], dropdownState: 'closed' }
  }

  public componentDidMount() {
    this.load()
  }

  public componentWillUnmount() {
    this.props.dispatcher.setSubmodulesButtonVisible(false)
  }

  public componentDidUpdate(
    prevProps: ISubmodulesDropdownProps,
    prevState: ISubmodulesDropdownState
  ) {
    const visible = this.state.submodules.length > 0
    if (visible !== prevState.submodules.length > 0) {
      // Let the toolbar make room for the button (or take the room back).
      this.props.dispatcher.setSubmodulesButtonVisible(visible)
    }

    if (prevProps.repository.id !== this.props.repository.id) {
      this.setState({ submodules: [], dropdownState: 'closed' })
      this.load()
    } else if (prevProps.refreshKey !== this.props.refreshKey) {
      this.load()
    }
  }

  private async load() {
    const id = ++this.loadId
    const { repository } = this.props
    try {
      const submodules = await getSubmoduleStatuses(repository)
      if (id === this.loadId) {
        this.setState({ submodules })
      }
    } catch (e) {
      log.error(`Could not read submodules of ${repository.path}`, e)
    }
  }

  private onDropdownStateChanged = (dropdownState: DropdownState) => {
    this.setState({ dropdownState })
    if (dropdownState === 'open') {
      this.load()
    }
  }

  private onItemClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const path = event.currentTarget.dataset.path
    if (path === undefined) {
      return
    }
    this.setState({ dropdownState: 'closed' })
    const { dispatcher, repository, repositories } = this.props
    openSubmodule(dispatcher, repository, path, repositories)
  }

  private renderSubmodule = (submodule: ISubmoduleStatus) => {
    const { path, state, sha, recordedSha } = submodule
    const disabled = state === 'uninitialized'
    const commit =
      state === 'modified' && sha !== recordedSha
        ? `${shortSha(recordedSha)} → ${shortSha(sha)}`
        : shortSha(sha)

    return (
      <li key={path}>
        <button
          className={classNames('submodule-item', `state-${state}`)}
          disabled={disabled}
          data-path={path}
          onClick={this.onItemClick}
        >
          <span className="submodule-item-header">
            <span className="submodule-name">{Path.basename(path)}</span>
            <span className="submodule-state">{StateLabels[state]}</span>
          </span>
          <span className="submodule-detail">
            {path} · <code>{commit}</code>
          </span>
        </button>
      </li>
    )
  }

  private onFoldoutResize = (width: number) =>
    this.props.dispatcher.setToolbarPopupWidth('submodules', width)

  private onFoldoutReset = () =>
    this.props.dispatcher.setToolbarPopupWidth('submodules', null)

  // The handle sits outside the scrolling list, on the foldout itself.
  private renderFoldout = () => (
    <>
      <PopupResizeHandle
        edge="left"
        minimumWidth={300}
        onResize={this.onFoldoutResize}
        onReset={this.onFoldoutReset}
      />
      <div className="submodules-foldout">
        <ul>{this.state.submodules.map(this.renderSubmodule)}</ul>
      </div>
    </>
  )

  public render() {
    const { submodules, dropdownState } = this.state
    if (submodules.length === 0) {
      return null
    }

    const changed = submodules.filter(
      s => s.state === 'modified' || s.state === 'conflict'
    ).length
    // Like the other toolbar buttons: a small label above, the summary below.
    const summary =
      changed > 0
        ? `${submodules.length} · ${changed} changed`
        : `${submodules.length} up to date`

    // The button sits at the toolbar's end, so the foldout hugs the window's
    // right edge instead of starting at the button and running off screen.
    const foldoutStyleOverrides: React.CSSProperties = {
      marginLeft: 0,
      right: 0,
      width: this.props.foldoutWidth,
    }

    // The button fills the rest of the toolbar (see
    // _submodules-dropdown.scss).
    return (
      <ToolbarDropdown
        className="submodules-button"
        buttonClassName="submodules-toolbar-button"
        icon={octicons.fileSubmodule}
        title={summary}
        description="Submodules"
        tooltip="Open a submodule"
        dropdownState={dropdownState}
        onDropdownStateChanged={this.onDropdownStateChanged}
        dropdownContentRenderer={this.renderFoldout}
        enableFocusTrap={this.props.enableFocusTrap}
        foldoutStyleOverrides={foldoutStyleOverrides}
      />
    )
  }
}
