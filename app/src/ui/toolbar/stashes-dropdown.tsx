import * as React from 'react'
import classNames from 'classnames'
import { Dispatcher } from '../dispatcher'
import * as octicons from '../octicons/octicons.generated'
import { Repository } from '../../models/repository'
import { IStashListEntry } from '../../models/stash-entry'
import { ToolbarDropdown, DropdownState } from './dropdown'
import { Button } from '../lib/button'
import { StashListItem } from './stash-list-item'
import { Resizable } from '../resizable'
import { IConstrainedValue } from '../../lib/app-state'

interface IStashesDropdownProps {
  readonly dispatcher: Dispatcher
  readonly repository: Repository
  /** Every stash in the repository, newest first. */
  readonly stashes: ReadonlyArray<IStashListEntry>
  /** Whether there's anything in the working tree to stash. */
  readonly hasChanges: boolean
  /** The button's width, resizable like the other toolbar buttons. */
  readonly width: IConstrainedValue
  /**
   * Whether the button is the toolbar's last and fills what's left, as it
   * is when there's no Submodules button after it.
   */
  readonly fillToolbar: boolean
  readonly enableFocusTrap: boolean
}

interface IStashesDropdownState {
  readonly dropdownState: DropdownState
  /** The name typed for the next stash. */
  readonly newStashName: string
  /** Whether a stash action is running; the others wait for it. */
  readonly busy: boolean
}

/** The foldout hugs the window's right edge, as the button sits near it. */
const foldoutStyleOverrides: React.CSSProperties = {
  marginLeft: 0,
  right: 0,
  width: 380,
}

/**
 * The toolbar's Stashes button, as in Fork: every stash in the repository,
 * to view, apply, pop, rename or drop, and a way to stash all changes under
 * a name.
 */
export class StashesDropdown extends React.Component<
  IStashesDropdownProps,
  IStashesDropdownState
> {
  public constructor(props: IStashesDropdownProps) {
    super(props)
    this.state = { dropdownState: 'closed', newStashName: '', busy: false }
  }

  public componentDidUpdate(prevProps: IStashesDropdownProps) {
    if (prevProps.repository.id !== this.props.repository.id) {
      this.setState({ dropdownState: 'closed', newStashName: '' })
    }
  }

  private onDropdownStateChanged = (dropdownState: DropdownState) =>
    this.setState({ dropdownState })

  private onResize = (width: number) =>
    this.props.dispatcher.setStashesButtonWidth(width)

  private onReset = () => this.props.dispatcher.resetStashesButtonWidth()

  /** Run one stash action at a time, reporting what goes wrong. */
  private async run(action: () => Promise<unknown>) {
    this.setState({ busy: true })
    try {
      await action()
    } catch (e) {
      this.props.dispatcher.postError(
        e instanceof Error ? e : new Error(String(e))
      )
    } finally {
      this.setState({ busy: false })
    }
  }

  private onNameChanged = (event: React.ChangeEvent<HTMLInputElement>) =>
    this.setState({ newStashName: event.currentTarget.value })

  private onCreate = (event: React.FormEvent) => {
    event.preventDefault()
    const { dispatcher, repository } = this.props
    const name = this.state.newStashName
    this.run(async () => {
      if (await dispatcher.createNamedStash(repository, name)) {
        this.setState({ newStashName: '' })
      }
    })
  }

  private onView = (entry: IStashListEntry) => {
    this.setState({ dropdownState: 'closed' })
    this.props.dispatcher.viewStash(this.props.repository, entry.stashSha)
  }

  private onApply = (entry: IStashListEntry) =>
    this.run(() =>
      this.props.dispatcher.applyStash(this.props.repository, entry.stashSha)
    )

  private onPop = (entry: IStashListEntry) =>
    this.run(() => this.props.dispatcher.popStash(this.props.repository, entry))

  private onDrop = (entry: IStashListEntry) =>
    this.run(() =>
      this.props.dispatcher.dropStash(this.props.repository, entry)
    )

  private onRename = (entry: IStashListEntry, name: string) =>
    this.run(() =>
      this.props.dispatcher.renameStash(
        this.props.repository,
        entry.stashSha,
        name
      )
    )

  private renderStash = (entry: IStashListEntry) => (
    <StashListItem
      key={entry.stashSha}
      entry={entry}
      disabled={this.state.busy}
      onView={this.onView}
      onApply={this.onApply}
      onPop={this.onPop}
      onDrop={this.onDrop}
      onRename={this.onRename}
    />
  )

  private renderFoldout = () => {
    const { stashes, hasChanges } = this.props
    const { busy, newStashName } = this.state

    return (
      <div className="stashes-foldout">
        <form className="stash-create" onSubmit={this.onCreate}>
          <input
            className="stash-create-name"
            aria-label="Name for the new stash"
            placeholder={hasChanges ? 'Name the stash' : 'No changes to stash'}
            value={newStashName}
            onChange={this.onNameChanged}
            disabled={!hasChanges}
          />
          <Button type="submit" disabled={!hasChanges || busy}>
            {__DARWIN__ ? 'Stash All Changes' : 'Stash all changes'}
          </Button>
        </form>
        {stashes.length === 0 ? (
          <div className="stashes-empty">No stashes in this repository.</div>
        ) : (
          <ul className="stash-list">{stashes.map(this.renderStash)}</ul>
        )}
      </div>
    )
  }

  public render() {
    const count = this.props.stashes.length
    const title =
      count === 0 ? 'None' : `${count} ${count === 1 ? 'stash' : 'stashes'}`

    const dropdown = (
      <ToolbarDropdown
        className={classNames('stashes-button', {
          fill: this.props.fillToolbar,
        })}
        buttonClassName="stashes-toolbar-button"
        icon={octicons.archive}
        title={title}
        description="Stashes"
        tooltip="Manage stashes"
        dropdownState={this.state.dropdownState}
        onDropdownStateChanged={this.onDropdownStateChanged}
        dropdownContentRenderer={this.renderFoldout}
        enableFocusTrap={this.props.enableFocusTrap}
        foldoutStyleOverrides={foldoutStyleOverrides}
      />
    )

    // Filling the toolbar, its width follows the window, not a drag.
    if (this.props.fillToolbar) {
      return dropdown
    }

    const { width } = this.props
    return (
      <Resizable
        width={width.value}
        onReset={this.onReset}
        onResize={this.onResize}
        maximumWidth={width.max}
        minimumWidth={width.min}
        description="Stashes button"
      >
        {dropdown}
      </Resizable>
    )
  }
}
