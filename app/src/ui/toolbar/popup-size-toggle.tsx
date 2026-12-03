import * as React from 'react'
import { Button } from '../lib/button'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'

interface IPopupSizeToggleProps {
  /** Whether the popups are expanded now. */
  readonly expanded: boolean
  readonly onToggle: (expanded: boolean) => void
}

/**
 * The button in the top-right corner of the Branches and Submodules popups
 * that expands or collapses them; both share one width, so either button
 * changes both.
 */
export class PopupSizeToggle extends React.Component<IPopupSizeToggleProps> {
  private onClick = () => this.props.onToggle(!this.props.expanded)

  public render() {
    const { expanded } = this.props
    const label = expanded ? 'Collapse popup' : 'Expand popup'
    return (
      <Button
        className="popup-size-toggle"
        onClick={this.onClick}
        ariaLabel={label}
        tooltip={label}
      >
        <Octicon
          symbol={expanded ? octicons.screenNormal : octicons.screenFull}
        />
      </Button>
    )
  }
}
