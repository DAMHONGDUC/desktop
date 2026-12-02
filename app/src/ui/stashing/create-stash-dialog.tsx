import * as React from 'react'
import { Dispatcher } from '../dispatcher'
import { Repository } from '../../models/repository'
import { WorkingDirectoryFileChange } from '../../models/status'
import { Dialog, DialogContent, DialogFooter } from '../dialog'
import { OkCancelButtonGroup } from '../dialog/ok-cancel-button-group'
import { TextBox } from '../lib/text-box'
import { PathText } from '../lib/path-text'

interface ICreateStashDialogProps {
  readonly dispatcher: Dispatcher
  readonly repository: Repository
  /** The files to stash, or null to stash every change. */
  readonly files: ReadonlyArray<WorkingDirectoryFileChange> | null
  readonly onDismissed: () => void
}

interface ICreateStashDialogState {
  readonly name: string
  readonly stashing: boolean
}

/**
 * Asks for a name and stashes some files, or every change, under it. The
 * stash joins the others in the toolbar's Stashes list.
 */
export class CreateStashDialog extends React.Component<
  ICreateStashDialogProps,
  ICreateStashDialogState
> {
  public constructor(props: ICreateStashDialogProps) {
    super(props)
    this.state = { name: '', stashing: false }
  }

  private onNameChanged = (name: string) => this.setState({ name })

  private onSubmit = async () => {
    const { dispatcher, repository, files, onDismissed } = this.props
    this.setState({ stashing: true })
    try {
      await dispatcher.createNamedStash(
        repository,
        this.state.name.trim(),
        files ?? undefined
      )
    } finally {
      onDismissed()
    }
  }

  private renderWhat() {
    const { files } = this.props
    if (files === null) {
      return <p>Every change in the working tree will be stashed.</p>
    }
    if (files.length === 1) {
      return (
        <p className="create-stash-file">
          <PathText path={files[0].path} />
        </p>
      )
    }
    return <p>{files.length} selected files will be stashed.</p>
  }

  public render() {
    const { files } = this.props
    const okText =
      files === null || files.length > 1
        ? __DARWIN__
          ? 'Stash Changes'
          : 'Stash changes'
        : __DARWIN__
        ? 'Stash File'
        : 'Stash file'

    return (
      <Dialog
        id="create-stash"
        title={__DARWIN__ ? 'Stash Changes' : 'Stash changes'}
        onDismissed={this.props.onDismissed}
        onSubmit={this.onSubmit}
        loading={this.state.stashing}
        disabled={this.state.stashing}
      >
        <DialogContent>
          {this.renderWhat()}
          <TextBox
            label="Name"
            placeholder="Optional"
            value={this.state.name}
            onValueChanged={this.onNameChanged}
            autoFocus={true}
          />
        </DialogContent>
        <DialogFooter>
          <OkCancelButtonGroup okButtonText={okText} />
        </DialogFooter>
      </Dialog>
    )
  }
}
