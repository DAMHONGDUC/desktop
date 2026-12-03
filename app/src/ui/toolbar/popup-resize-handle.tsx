import * as React from 'react'

interface IPopupResizeHandleProps {
  /** The popup's edge the handle sits on: the one away from its anchor. */
  readonly edge: 'left' | 'right'
  readonly minimumWidth: number
  readonly onResize: (width: number) => void
  /** Called on a double-click, to go back to the default width. */
  readonly onReset: () => void
}

/**
 * The draggable edge of a toolbar popup (Branches, Submodules): drag it to
 * widen or narrow the popup, double-click it for the default width. The
 * popup's foldout is its containing block.
 */
export class PopupResizeHandle extends React.Component<IPopupResizeHandleProps> {
  private startX: number | null = null
  private startWidth: number | null = null
  /** The widest the popup fits, from its anchor to the window's far edge. */
  private maximumWidth = Infinity

  public componentWillUnmount() {
    this.stopListening()
  }

  private onMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return
    }
    const popup = event.currentTarget.parentElement?.getBoundingClientRect()
    if (popup === undefined) {
      return
    }
    // The width it shows, which the window may hold below the one stored.
    this.startX = event.clientX
    this.startWidth = popup.width
    this.maximumWidth =
      this.props.edge === 'left' ? popup.right : window.innerWidth - popup.left
    document.addEventListener('mousemove', this.onMouseMove)
    document.addEventListener('mouseup', this.onMouseUp)
    event.preventDefault()
  }

  private onMouseMove = (event: MouseEvent) => {
    if (this.startX === null || this.startWidth === null) {
      return
    }
    // Dragging the left edge left widens the popup, as does the right edge
    // dragged right.
    const delta = event.clientX - this.startX
    const width =
      this.startWidth + (this.props.edge === 'left' ? -delta : delta)
    const { minimumWidth } = this.props
    this.props.onResize(
      Math.round(Math.min(this.maximumWidth, Math.max(minimumWidth, width)))
    )
    event.preventDefault()
  }

  private onMouseUp = () => this.stopListening()

  private stopListening() {
    this.startX = null
    this.startWidth = null
    document.removeEventListener('mousemove', this.onMouseMove)
    document.removeEventListener('mouseup', this.onMouseUp)
  }

  public render() {
    return (
      <div
        className={`popup-resize-handle ${this.props.edge}`}
        onMouseDown={this.onMouseDown}
        onDoubleClick={this.props.onReset}
        aria-hidden={true}
      />
    )
  }
}
