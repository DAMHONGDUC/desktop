import * as React from 'react'
import classNames from 'classnames'
import { IStashListEntry } from '../../models/stash-entry'
import { Button } from '../lib/button'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'
import { RelativeTime } from '../relative-time'
import { IMenuItem, showContextualMenu } from '../../lib/menu-item'

/** What a stash is shown as: its name, or where it came from if it has none. */
export function getStashTitle(entry: IStashListEntry) {
  if (entry.title.length > 0) {
    return entry.title
  }
  return entry.branchName.length > 0
    ? `Stashed on ${entry.branchName}`
    : 'Stashed changes'
}

interface IStashListItemProps {
  readonly entry: IStashListEntry
  /** Whether its changes are the ones shown beside the list. */
  readonly selected: boolean
  /** While another stash action runs, every action is off. */
  readonly disabled: boolean
  readonly onView: (entry: IStashListEntry) => void
  readonly onApply: (entry: IStashListEntry) => void
  readonly onPop: (entry: IStashListEntry) => void
  readonly onDrop: (entry: IStashListEntry) => void
  readonly onRename: (entry: IStashListEntry, name: string) => void
}

interface IStashListItemState {
  /** The name being typed while renaming, or null when not renaming. */
  readonly newName: string | null
  /** Whether the row asks to confirm dropping the stash. */
  readonly confirmingDrop: boolean
}

/**
 * A stash in the sidebar's Stashes tab: click to see its changes, with
 * buttons to apply, pop, rename and drop it (also on right click).
 */
export class StashListItem extends React.Component<
  IStashListItemProps,
  IStashListItemState
> {
  public constructor(props: IStashListItemProps) {
    super(props)
    this.state = { newName: null, confirmingDrop: false }
  }

  private onView = () => this.props.onView(this.props.entry)
  private onApply = () => this.props.onApply(this.props.entry)
  private onPop = () => this.props.onPop(this.props.entry)

  private onStartRename = () =>
    this.setState({ newName: this.props.entry.title, confirmingDrop: false })

  private onAskDrop = () => this.setState({ confirmingDrop: true })
  private onCancelDrop = () => this.setState({ confirmingDrop: false })

  private onDrop = () => {
    this.setState({ confirmingDrop: false })
    this.props.onDrop(this.props.entry)
  }

  private onNameChanged = (event: React.ChangeEvent<HTMLInputElement>) =>
    this.setState({ newName: event.currentTarget.value })

  /** Save the new name, unless it's empty or unchanged. */
  private onFinishRename = () => {
    const name = (this.state.newName ?? '').trim()
    this.setState({ newName: null })
    if (name.length > 0 && name !== this.props.entry.title) {
      this.props.onRename(this.props.entry, name)
    }
  }

  private onRenameKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      this.onFinishRename()
    } else if (event.key === 'Escape') {
      // Cancel the rename without closing the foldout.
      event.preventDefault()
      event.stopPropagation()
      this.setState({ newName: null })
    }
  }

  private onContextMenu = (event: React.MouseEvent) => {
    event.preventDefault()
    const enabled = !this.props.disabled
    const items: ReadonlyArray<IMenuItem> = [
      { label: 'Show Changes', action: this.onView },
      { type: 'separator' },
      { label: 'Apply', action: this.onApply, enabled },
      { label: 'Pop', action: this.onPop, enabled },
      { type: 'separator' },
      { label: 'Rename…', action: this.onStartRename, enabled },
      { label: 'Drop…', action: this.onAskDrop, enabled },
    ]
    showContextualMenu(items)
  }

  private renderMain() {
    const { entry } = this.props
    if (this.state.newName !== null) {
      return (
        <input
          className="stash-rename"
          aria-label="Stash name"
          value={this.state.newName}
          onChange={this.onNameChanged}
          onKeyDown={this.onRenameKeyDown}
          onBlur={this.onFinishRename}
          autoFocus={true}
        />
      )
    }

    return (
      <button className="stash-open" onClick={this.onView}>
        <span className="stash-title">{getStashTitle(entry)}</span>
        <span className="stash-detail">
          {entry.branchName.length > 0 ? `${entry.branchName} · ` : ''}
          <RelativeTime date={entry.createdAt} />
        </span>
      </button>
    )
  }

  private renderActions() {
    const { disabled } = this.props
    if (this.state.confirmingDrop) {
      return (
        <span className="stash-actions confirm">
          <Button
            className="stash-drop-confirm"
            size="small"
            onClick={this.onDrop}
            disabled={disabled}
          >
            Drop
          </Button>
          <Button size="small" onClick={this.onCancelDrop}>
            Cancel
          </Button>
        </span>
      )
    }

    return (
      <span className="stash-actions">
        <Button
          className="stash-action"
          onClick={this.onApply}
          disabled={disabled}
          tooltip="Apply, keeping the stash"
          ariaLabel="Apply"
        >
          <Octicon symbol={octicons.copy} />
        </Button>
        <Button
          className="stash-action"
          onClick={this.onPop}
          disabled={disabled}
          tooltip="Pop: apply, then drop the stash"
          ariaLabel="Pop"
        >
          <Octicon symbol={octicons.download} />
        </Button>
        <Button
          className="stash-action"
          onClick={this.onStartRename}
          disabled={disabled}
          tooltip="Rename"
          ariaLabel="Rename"
        >
          <Octicon symbol={octicons.pencil} />
        </Button>
        <Button
          className="stash-action danger"
          onClick={this.onAskDrop}
          disabled={disabled}
          tooltip="Drop"
          ariaLabel="Drop"
        >
          <Octicon symbol={octicons.trash} />
        </Button>
      </span>
    )
  }

  public render() {
    return (
      <li
        className={classNames('stash-item', {
          confirming: this.state.confirmingDrop,
          selected: this.props.selected,
        })}
        onContextMenu={this.onContextMenu}
      >
        {this.renderMain()}
        {this.renderActions()}
      </li>
    )
  }
}
