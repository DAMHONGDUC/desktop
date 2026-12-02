import * as React from 'react'

import { Repository } from '../../models/repository'
import { Dialog, DialogContent, DialogFooter } from '../dialog'
import { OkCancelButtonGroup } from '../dialog/ok-cancel-button-group'
import { TextBox } from '../lib/text-box'
import {
  addRepositoryToGroup,
  getCustomRepositoryGroups,
  isReservedRepositoryGroupName,
  renameCustomRepositoryGroup,
} from '../../lib/custom-repository-groups'

interface IRepositoryGroupNameDialogProps {
  readonly onDismissed: () => void
  /** Repository to move into the new group, if any. */
  readonly repository: Repository | null
  /** Existing group to rename; null creates a new group. */
  readonly groupName: string | null
}

interface IRepositoryGroupNameDialogState {
  readonly name: string
}

/** Create or rename a custom repository group. */
export class RepositoryGroupNameDialog extends React.Component<
  IRepositoryGroupNameDialogProps,
  IRepositoryGroupNameDialogState
> {
  public constructor(props: IRepositoryGroupNameDialogProps) {
    super(props)
    this.state = { name: props.groupName ?? '' }
  }

  public render() {
    const renaming = this.props.groupName !== null
    const title = renaming
      ? __DARWIN__
        ? 'Rename Group'
        : 'Rename group'
      : __DARWIN__
      ? 'New Group'
      : 'New group'

    const name = this.state.name.trim()
    const reserved = isReservedRepositoryGroupName(name)
    const exists =
      name !== this.props.groupName &&
      getCustomRepositoryGroups().groups.includes(name)

    return (
      <Dialog
        id="repository-group-name"
        title={title}
        onDismissed={this.props.onDismissed}
        onSubmit={this.onSubmit}
      >
        <DialogContent>
          <p>
            <TextBox
              label="Group name"
              value={this.state.name}
              onValueChanged={this.onNameChanged}
              autoFocus={true}
            />
          </p>
          {reserved && (
            <p className="description">
              "{name}" is the system group and can't be used as a name.
            </p>
          )}
          {exists && !renaming && (
            <p className="description">
              The repository will be added to the existing group "{name}".
            </p>
          )}
          {exists && renaming && (
            <p className="description">
              A group named "{name}" already exists.
            </p>
          )}
        </DialogContent>
        <DialogFooter>
          <OkCancelButtonGroup
            okButtonText={renaming ? 'Rename' : 'Create'}
            okButtonDisabled={
              name.length === 0 || reserved || (renaming && exists)
            }
          />
        </DialogFooter>
      </Dialog>
    )
  }

  private onNameChanged = (name: string) => {
    this.setState({ name })
  }

  private onSubmit = () => {
    const name = this.state.name.trim()
    if (this.props.groupName !== null) {
      renameCustomRepositoryGroup(this.props.groupName, name)
    } else {
      addRepositoryToGroup(name, this.props.repository?.id)
    }
    this.props.onDismissed()
  }
}
