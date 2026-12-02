import * as React from 'react'
import { Dispatcher } from '../dispatcher'
import * as octicons from '../octicons/octicons.generated'
import { ToolbarDropdown, DropdownState } from './dropdown'
import { Octicon } from '../octicons'

interface IToolbarSettingsDropdownProps {
  readonly dispatcher: Dispatcher
  /**
   * Whether the diff of the tab in view (Changes or History) hides
   * whitespace, or null when no repository is open.
   */
  readonly hideWhitespaceInDiff: boolean | null
  readonly onHideWhitespaceInDiffChanged: (hide: boolean) => void
  /** Whether diffs show side by side rather than unified. */
  readonly showSideBySideDiff: boolean
  /** Whether commits naming an AI tool as co-author are refused. */
  readonly blockAICoAuthorCommits: boolean
  /** Whether the window fits itself to a screen it's moved to. */
  readonly autoFitWindowToScreen: boolean
  readonly enableFocusTrap: boolean
}

interface IToolbarSettingsDropdownState {
  readonly dropdownState: DropdownState
}

/** The foldout hugs the window's right edge, as the button sits at it. */
const foldoutStyleOverrides: React.CSSProperties = {
  marginLeft: 0,
  right: 0,
  width: 240,
}

interface ISettingSwitchProps {
  readonly label: string
  readonly checked: boolean
  readonly disabled?: boolean
  readonly onChange: (checked: boolean) => void
}

/** A one-line setting: its label, with a switch on the right. */
class SettingSwitch extends React.Component<ISettingSwitchProps> {
  private onChange = (event: React.ChangeEvent<HTMLInputElement>) =>
    this.props.onChange(event.currentTarget.checked)

  public render() {
    const { label, checked, disabled } = this.props
    return (
      <label className="toolbar-settings-row">
        <span className="toolbar-settings-label">{label}</span>
        <input
          type="checkbox"
          role="switch"
          className="toolbar-settings-switch"
          checked={checked}
          disabled={disabled}
          onChange={this.onChange}
        />
      </label>
    )
  }
}

/**
 * The gear at the toolbar's end, holding every setting of this fork in one
 * small foldout: how diffs show, refusing AI co-author commits, and laying
 * the toolbar out afresh.
 */
export class ToolbarSettingsDropdown extends React.Component<
  IToolbarSettingsDropdownProps,
  IToolbarSettingsDropdownState
> {
  public constructor(props: IToolbarSettingsDropdownProps) {
    super(props)
    this.state = { dropdownState: 'closed' }
  }

  private onDropdownStateChanged = (dropdownState: DropdownState) =>
    this.setState({ dropdownState })

  private onShowSideBySideDiffChanged = (sideBySide: boolean) =>
    this.props.dispatcher.onShowSideBySideDiffChanged(sideBySide)

  private onBlockAICoAuthorChanged = (block: boolean) =>
    this.props.dispatcher.setBlockAICoAuthorCommits(block)

  private onAutoFitChanged = (enabled: boolean) =>
    this.props.dispatcher.setAutoFitWindowToScreen(enabled)

  private onResetLayout = () => {
    this.setState({ dropdownState: 'closed' })
    this.props.dispatcher.resetToolbarLayout()
  }

  private renderFoldout = () => {
    const { hideWhitespaceInDiff } = this.props
    return (
      <div className="toolbar-settings-foldout">
        <SettingSwitch
          label="Split diff"
          checked={this.props.showSideBySideDiff}
          onChange={this.onShowSideBySideDiffChanged}
        />
        <SettingSwitch
          label="Hide whitespace"
          checked={hideWhitespaceInDiff === true}
          disabled={hideWhitespaceInDiff === null}
          onChange={this.props.onHideWhitespaceInDiffChanged}
        />
        <SettingSwitch
          label="Block AI co-authors"
          checked={this.props.blockAICoAuthorCommits}
          onChange={this.onBlockAICoAuthorChanged}
        />
        <SettingSwitch
          label="Fit window to each screen"
          checked={this.props.autoFitWindowToScreen}
          onChange={this.onAutoFitChanged}
        />
        <div className="toolbar-settings-separator" />
        <button className="toolbar-settings-row" onClick={this.onResetLayout}>
          <span className="toolbar-settings-label">
            {__DARWIN__ ? 'Reset Toolbar Layout' : 'Reset toolbar layout'}
          </span>
          <Octicon className="toolbar-settings-icon" symbol={octicons.sync} />
        </button>
      </div>
    )
  }

  public render() {
    return (
      <ToolbarDropdown
        className="toolbar-settings-button"
        buttonClassName="toolbar-settings-toolbar-button"
        icon={octicons.gear}
        tooltip="Settings"
        showDisclosureArrow={false}
        dropdownState={this.state.dropdownState}
        onDropdownStateChanged={this.onDropdownStateChanged}
        dropdownContentRenderer={this.renderFoldout}
        enableFocusTrap={this.props.enableFocusTrap}
        foldoutStyleOverrides={foldoutStyleOverrides}
      />
    )
  }
}
