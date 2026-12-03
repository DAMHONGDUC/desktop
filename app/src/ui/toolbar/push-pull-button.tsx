import * as React from 'react'

import { Progress } from '../../models/progress'
import { Repository } from '../../models/repository'
import { IAheadBehind } from '../../models/branch'
import { TipState } from '../../models/tip'
import { FetchType } from '../../models/fetch'
import { Resizable } from '../resizable'

import { Dispatcher } from '../dispatcher'
import { OcticonSymbolVariant, syncClockwise } from '../octicons'
import * as octicons from '../octicons/octicons.generated'
import { RelativeTime } from '../relative-time'

import { ToolbarButton, ToolbarButtonStyle } from './button'
import classNames from 'classnames'
import { DropdownState } from './dropdown'
import { FoldoutType, IConstrainedValue } from '../../lib/app-state'
import { ForcePushBranchState } from '../../lib/rebase'
import { AriaLiveContainer } from '../accessibility/aria-live-container'
import { formatCompactNumber } from '../../lib/format-number'

interface IPushPullButtonProps {
  /**
   * The ahead/behind count for the current branch. If null, it indicates the
   * branch doesn't have an upstream.
   */
  readonly aheadBehind: IAheadBehind | null

  /** The name of the remote. */
  readonly remoteName: string | null

  /** Is a push/pull/fetch in progress? */
  readonly networkActionInProgress: boolean
  readonly disabled?: boolean

  /** The date of the last fetch. */
  readonly lastFetched: Date | null

  /** Progress information associated with the current operation */
  readonly progress: Progress | null

  /** The global dispatcher, to invoke repository operations. */
  readonly dispatcher: Dispatcher

  /** The current repository */
  readonly repository: Repository

  /**
   * Indicate whether the current branch is valid, unborn or detached HEAD
   *
   * Used for setting the enabled/disabled and the description text.
   */
  readonly tipState: TipState

  /** Has the user configured pull.rebase to anything? */
  readonly pullWithRebase?: boolean

  /** Is the detached HEAD state related to a rebase or not? */
  readonly rebaseInProgress: boolean

  /** Force push state of the current branch */
  readonly forcePushBranchState: ForcePushBranchState

  /** Whether this component should show its onboarding tutorial nudge arrow */
  readonly shouldNudge: boolean

  /**
   * The number of tags that would get pushed if the user performed a push.
   */
  readonly numTagsToPush: number

  /** Whether or not the push-pull dropdown is currently open */
  readonly isDropdownOpen: boolean

  /** Will the app prompt the user to confirm a force push? */
  readonly askForConfirmationOnForcePush: boolean

  /** Whether the dropdown will trap focus or not. Defaults to true.
   *
   * Example of usage: If a dropdown is open and then a dialog subsequently, the
   * focus trap logic will stop propagation of the focus event to the dialog.
   * Thus, we want to disable this when dialogs are open since they will be
   * using the dialog focus management.
   */
  readonly enableFocusTrap: boolean

  /** The width of the resizable push/pull button, as derived from AppState. */
  readonly pushPullButtonWidth: IConstrainedValue

  /**
   * An event handler for when the drop down is opened, or closed, by a pointer
   * event or by pressing the space or enter key while focused.
   *
   * @param state    - The new state of the drop down
   */
  readonly onDropdownStateChanged: (state: DropdownState) => void
}

type ActionInProgress = 'push' | 'pull' | 'fetch' | 'force push'

interface IPushPullButtonState {
  readonly screenReaderStateMessage: string | null
  readonly actionInProgress: ActionInProgress | null
}

/** "1 commit", "3 commits". */
function countOf(n: number, noun: string) {
  return `${formatCompactNumber(n)} ${noun}${n === 1 ? '' : 's'}`
}

function renderLastFetched(lastFetched: Date | null): JSX.Element | string {
  if (lastFetched) {
    return (
      <span>
        Last fetched <RelativeTime date={lastFetched} />
      </span>
    )
  } else {
    return 'Never fetched'
  }
}

/**
 * This represents the "double arrow" icon used to show a force-push, and is a
 * less complicated icon than the generated Octicon from the `octicons` package.
 */
export const forcePushIcon: OcticonSymbolVariant = {
  w: 10,
  h: 16,
  p: [
    'M0 6a.75.75 0 0 0 .974.714L4.469 3.22a.75.75 0 0 1 1.06 0l3.478 3.478a.75.75 ' +
      '0 0 0 .772-1.228L5.53 1.22a.75.75 0 0 0-1.06 0L.22 5.47A.75.75 0 0 0 0 6zm0 ' +
      '3a.75.75 0 0 0 1.28.53l2.97-2.97V14a.75.75 0 1 0 1.5 0V6.56l2.97 2.97a.75.75 ' +
      '0 0 0 1.06-1.06L5.53 4.22a.75.75 0 0 0-1.06 0L.22 8.47A.75.75 0 0 0 0 9z',
  ],
}

/**
 * A button which pushes, pulls, or updates depending on the state of the
 * repository.
 */
export class PushPullButton extends React.Component<
  IPushPullButtonProps,
  IPushPullButtonState
> {
  public constructor(props: IPushPullButtonProps) {
    super(props)
    this.state = {
      screenReaderStateMessage: null,
      actionInProgress: null,
    }
  }

  public componentDidUpdate(prevProps: IPushPullButtonProps) {
    const progressChanged =
      (this.props.progress !== null && prevProps.progress == null) ||
      this.props.progress?.title !== prevProps.progress?.title

    const progressComplete =
      this.props.progress === null && prevProps.progress !== null

    if (progressChanged) {
      this.setScreenReaderLoadingStateMessage()
    }

    if (progressComplete) {
      this.setState({
        screenReaderStateMessage: `${
          this.state.actionInProgress ?? 'Pull, push, or fetch'
        } complete`,
        actionInProgress: null,
      })
    }
  }

  private isPullPushFetchProgress(kind: string): kind is ActionInProgress {
    return kind === 'push' || kind === 'pull' || kind === 'fetch'
  }

  private setScreenReaderLoadingStateMessage() {
    const { progress } = this.props

    if (progress === null) {
      return
    }

    const { description, title, kind } = progress
    const screenReaderStateMessage = `${title} ${description ?? 'Hang on…'}`
    const actionInProgress: ActionInProgress | null =
      this.state.actionInProgress === null && this.isPullPushFetchProgress(kind)
        ? kind
        : this.state.actionInProgress

    this.setState({ screenReaderStateMessage, actionInProgress })
  }

  /** The common props for all button states */
  private defaultButtonProps() {
    return {
      className: 'push-pull-button',
      style: ToolbarButtonStyle.Subtitle,
    }
  }

  private closeDropdown() {
    this.props.dispatcher.closeFoldout(FoldoutType.PushPull)
  }

  private push = () => {
    this.closeDropdown()
    this.props.dispatcher.push(this.props.repository)
  }

  /**
   * This is a hack to get the screen reader to read the message after the force
   * push confirm dialog closes.
   *
   * Problem: The dialog component sets the focus back to what ever was in the
   * `document.ActiveElement` when the dialog was opened. However the active
   * element is the force push button that is replaced with the fetch button.
   * Thus, the force push element is no longer present when the dialog closes
   * and the focus defaults to the document body. This means the sr message is
   * not read.
   *
   * Solution: Set the `document.ActiveElement` to an element containing the sr
   * element before opening the dialog so that it returns the focus to an
   * element containing the sr. You can do this by calling the `focus` element
   * of a tab focusable element hence adding the tab index.
   *
   * Other notes: If I set the focus to the sr element directly, it causes the
   * message to be read twice.
   */
  private setScreenReaderStateMessageFocus() {
    const srElement = document.getElementById('push-pull-button-state')
    if (srElement) {
      srElement.tabIndex = -1
      srElement.focus()
    }
  }

  private forcePushWithLease = () => {
    this.closeDropdown()

    this.setScreenReaderStateMessageFocus()
    this.props.dispatcher.confirmOrForcePush(this.props.repository)

    this.setState({ actionInProgress: 'force push' })
  }

  private pull = () => {
    this.closeDropdown()
    this.props.dispatcher.pull(this.props.repository)
  }

  private fetch = () => {
    this.closeDropdown()

    this.props.dispatcher.fetch(
      this.props.repository,
      FetchType.UserInitiatedTask
    )
  }

  /**
   * Handler called when the width of the push/pull button has changed
   * through an explicit resize event to the given width.
   *
   * @param width The new width of resizable button.
   */
  private onResize = (width: number) => {
    this.props.dispatcher.setPushPullButtonWidth(width)
  }

  /**
   * Handler called when the resizable push/pull button has been
   * asked to restore its original width.
   */
  private onReset = () => {
    this.props.dispatcher.resetPushPullButtonWidth()
  }

  public render() {
    return (
      <>
        <Resizable
          width={this.props.pushPullButtonWidth.value}
          onReset={this.onReset}
          onResize={this.onResize}
          maximumWidth={this.props.pushPullButtonWidth.max}
          minimumWidth={this.props.pushPullButtonWidth.min}
          description="Push pull button"
        >
          {this.renderButton()}
          <span id="push-pull-button-state">
            <AriaLiveContainer message={this.state.screenReaderStateMessage} />
          </span>
        </Resizable>
      </>
    )
  }

  private renderButton() {
    if (this.props.disabled) {
      return (
        <ToolbarButton
          {...this.defaultButtonProps()}
          icon={octicons.gitCommit}
          title="Local commit run"
          description="Finish or cancel before syncing"
          disabled={true}
        />
      )
    }
    const {
      progress,
      networkActionInProgress,
      aheadBehind,
      numTagsToPush,
      remoteName,
      repository,
      tipState,
      rebaseInProgress,
      lastFetched,
      pullWithRebase,
      forcePushBranchState,
    } = this.props

    if (progress !== null) {
      return this.progressButton(progress, networkActionInProgress)
    }

    if (remoteName === null) {
      return this.publishRepositoryButton(this.push)
    }

    if (tipState === TipState.Unborn) {
      return this.fetchButton(remoteName, lastFetched, this.fetch)
    }

    if (tipState === TipState.Detached) {
      return this.detachedHeadButton(rebaseInProgress)
    }

    if (aheadBehind === null) {
      const isGitHubRepository = repository.gitHubRepository !== null
      return this.publishBranchButton(
        isGitHubRepository,
        this.push,
        this.props.shouldNudge
      )
    }

    return this.syncButtons(
      remoteName,
      aheadBehind,
      numTagsToPush,
      lastFetched,
      pullWithRebase || false,
      forcePushBranchState
    )
  }

  private progressButton(progress: Progress, networkActionInProgress: boolean) {
    return (
      <ToolbarButton
        {...this.defaultButtonProps()}
        title={progress.title}
        description={progress.description || 'Hang on…'}
        progressValue={progress.value}
        icon={syncClockwise}
        iconClassName={networkActionInProgress ? 'spin' : ''}
        tooltip={progress.description}
        disabled={true}
      />
    )
  }

  private publishRepositoryButton(onClick: () => void) {
    return (
      <ToolbarButton
        {...this.defaultButtonProps()}
        title="Publish repository"
        description="Publish this repository to GitHub"
        className="push-pull-button"
        icon={octicons.upload}
        style={ToolbarButtonStyle.Subtitle}
        onClick={onClick}
      />
    )
  }

  private detachedHeadButton(rebaseInProgress: boolean) {
    const description = rebaseInProgress
      ? 'Rebase in progress'
      : 'Cannot publish detached HEAD'

    return (
      <ToolbarButton
        {...this.defaultButtonProps()}
        title="Publish branch"
        description={description}
        icon={octicons.upload}
        disabled={true}
      />
    )
  }

  private publishBranchButton(
    isGitHub: boolean,
    onClick: () => void,
    shouldNudge: boolean
  ) {
    const description = isGitHub
      ? 'Publish this branch to GitHub'
      : 'Publish this branch to the remote'

    const className = classNames('push-pull-button', 'nudge-arrow', {
      'nudge-arrow-up': shouldNudge,
    })

    return (
      <ToolbarButton
        {...this.defaultButtonProps()}
        title="Publish branch"
        description={description}
        icon={octicons.upload}
        onClick={onClick}
        className={className}
      />
    )
  }

  private fetchButton(
    remoteName: string,
    lastFetched: Date | null,
    onClick: () => void
  ) {
    const title = `Fetch ${remoteName}`
    return (
      <ToolbarButton
        {...this.defaultButtonProps()}
        title={title}
        description={renderLastFetched(lastFetched)}
        icon={syncClockwise}
        onClick={onClick}
      />
    )
  }

  /**
   * Fetch, with Pull and Push beside it: each its own button, the commits it
   * would bring in or send out on it, off when there are none. Once the
   * branch has diverged (or been rebased), Push force pushes, in orange,
   * asking first if the user wants that.
   */
  private syncButtons(
    remoteName: string,
    aheadBehind: IAheadBehind,
    numTagsToPush: number,
    lastFetched: Date | null,
    pullWithRebase: boolean,
    forcePushBranchState: ForcePushBranchState
  ) {
    const { ahead, behind } = aheadBehind
    const toPush = ahead + numTagsToPush
    const forcePush =
      forcePushBranchState === ForcePushBranchState.Recommended ||
      (forcePushBranchState === ForcePushBranchState.Available &&
        ahead > 0 &&
        behind > 0)

    const pullTooltip =
      behind === 0
        ? `Nothing to pull from ${remoteName}`
        : `Pull ${countOf(behind, 'commit')} from ${remoteName}` +
          (pullWithRebase ? ' with rebase' : '')

    const pushing = [
      ...(ahead > 0 ? [countOf(ahead, 'commit')] : []),
      ...(numTagsToPush > 0 ? [countOf(numTagsToPush, 'tag')] : []),
    ].join(' and ')
    const pushTooltip = forcePush
      ? `Force push ${pushing || 'this branch'} to ${remoteName}`
      : toPush === 0
      ? `Nothing to push to ${remoteName}`
      : `Push ${pushing} to ${remoteName}`

    return (
      <div className="push-pull-group">
        <ToolbarButton
          {...this.defaultButtonProps()}
          className="push-pull-button push-pull-fetch"
          title={`Fetch ${remoteName}`}
          description={renderLastFetched(lastFetched)}
          icon={syncClockwise}
          onClick={this.fetch}
        />
        <ToolbarButton
          className="push-pull-action"
          style={ToolbarButtonStyle.Subtitle}
          title={formatCompactNumber(behind)}
          description="Pull"
          icon={octicons.arrowDown}
          tooltip={pullTooltip}
          ariaLabel={pullTooltip}
          disabled={behind === 0}
          onClick={this.pull}
        />
        <ToolbarButton
          className={classNames('push-pull-action', {
            'force-push': forcePush,
          })}
          style={ToolbarButtonStyle.Subtitle}
          title={formatCompactNumber(toPush)}
          description={forcePush ? 'Force' : 'Push'}
          icon={forcePush ? forcePushIcon : octicons.arrowUp}
          tooltip={pushTooltip}
          ariaLabel={pushTooltip}
          disabled={toPush === 0 && !forcePush}
          onClick={forcePush ? this.forcePushWithLease : this.push}
        />
      </div>
    )
  }
}
