import * as React from 'react'
import { Dispatcher } from '../dispatcher'
import { Repository } from '../../models/repository'
import { IStashListEntry } from '../../models/stash-entry'
import { Button } from '../lib/button'
import { StashListItem } from './stash-list-item'

interface IStashesSidebarProps {
  readonly dispatcher: Dispatcher
  readonly repository: Repository
  /** Every stash in the repository, newest first. */
  readonly stashes: ReadonlyArray<IStashListEntry>
  /** The stash whose changes are shown beside the list, if any. */
  readonly selectedStashSha: string | null
  /** Whether there's anything in the working tree to stash. */
  readonly hasChanges: boolean
}

interface IStashesSidebarState {
  /** The name typed for the next stash. */
  readonly newStashName: string
  /** Whether a stash action is running; the others wait for it. */
  readonly busy: boolean
}

/**
 * The sidebar's Stashes tab, beside Changes and History: every stash in the
 * repository, to view, apply, pop, rename or drop, and a way to stash all
 * changes under a name.
 */
export class StashesSidebar extends React.Component<
  IStashesSidebarProps,
  IStashesSidebarState
> {
  public constructor(props: IStashesSidebarProps) {
    super(props)
    this.state = { newStashName: '', busy: false }
  }

  public componentDidUpdate(prevProps: IStashesSidebarProps) {
    if (prevProps.repository.id !== this.props.repository.id) {
      this.setState({ newStashName: '' })
    }
  }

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

  private onView = (entry: IStashListEntry) =>
    this.props.dispatcher.viewStash(this.props.repository, entry.stashSha)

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
      selected={entry.stashSha === this.props.selectedStashSha}
      disabled={this.state.busy}
      onView={this.onView}
      onApply={this.onApply}
      onPop={this.onPop}
      onDrop={this.onDrop}
      onRename={this.onRename}
    />
  )

  public render() {
    const { stashes, hasChanges } = this.props
    const { busy, newStashName } = this.state

    return (
      <div className="stashes-sidebar">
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
            {__DARWIN__ ? 'Stash All' : 'Stash all'}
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
}
