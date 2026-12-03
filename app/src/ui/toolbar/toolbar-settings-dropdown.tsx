import * as React from 'react'
import { Dispatcher } from '../dispatcher'
import * as octicons from '../octicons/octicons.generated'
import { ToolbarDropdown, DropdownState } from './dropdown'
import { Octicon } from '../octicons'
import { getName, getVersion } from '../lib/app-proxy'
import { CommitOptions } from '../../lib/app-state'
import {
  DefaultLayoutSizes,
  ILayoutSizes,
  ILayoutSizeSpec,
  LayoutSizeSpecs,
} from '../../models/layout-sizes'

/** The open repository's commit options, as the commit area had them. */
export interface IToolbarCommitOptions extends CommitOptions {
  readonly pushAfterCommit: boolean
  /** Whether pushing after a commit can be turned on now. */
  readonly canPushAfterCommit: boolean
}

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
  /** The open repository's commit options, or null with none open. */
  readonly commitOptions: IToolbarCommitOptions | null
  readonly onPushAfterCommitChanged: (enabled: boolean) => void
  readonly onCommitOptionsChanged: (options: Partial<CommitOptions>) => void
  /** Whether commits naming an AI tool as co-author are refused. */
  readonly blockAICoAuthorCommits: boolean
  /** Whether the window fits itself to a screen it's moved to. */
  readonly autoFitWindowToScreen: boolean
  /** The sizes set in the Sizes group, as percentages. */
  readonly layoutSizes: ILayoutSizes
  readonly enableFocusTrap: boolean
}

interface IToolbarSettingsDropdownState {
  readonly dropdownState: DropdownState
}

/** The foldout hugs the window's right edge, as the button sits at it. */
const foldoutStyleOverrides: React.CSSProperties = {
  marginLeft: 0,
  right: 0,
  width: 260,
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

interface ISettingPercentProps {
  readonly spec: ILayoutSizeSpec
  readonly value: number
  readonly onChange: (key: keyof ILayoutSizes, value: number) => void
}

interface ISettingPercentState {
  /** What's typed, kept until Enter or leaving the field. */
  readonly draft: string | null
}

/**
 * A one-line size: its label, with a percentage field on the right. What's
 * typed is applied on Enter or on leaving the field, so a value isn't
 * clamped halfway through being typed.
 */
class SettingPercent extends React.Component<
  ISettingPercentProps,
  ISettingPercentState
> {
  public constructor(props: ISettingPercentProps) {
    super(props)
    this.state = { draft: null }
  }

  private onChange = (event: React.ChangeEvent<HTMLInputElement>) =>
    this.setState({ draft: event.currentTarget.value })

  private commit = () => {
    const { draft } = this.state
    this.setState({ draft: null })
    const value = draft === null ? NaN : parseFloat(draft)
    if (Number.isFinite(value)) {
      this.props.onChange(this.props.spec.key, value)
    }
  }

  private onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      this.commit()
    } else if (event.key === 'Escape' && this.state.draft !== null) {
      event.stopPropagation()
      this.setState({ draft: null })
    }
  }

  public render() {
    const { spec, value } = this.props
    const id = `layout-size-${spec.key}`
    return (
      <div className="toolbar-settings-row">
        <label className="toolbar-settings-label" htmlFor={id}>
          {spec.label}
        </label>
        <span className="toolbar-settings-percent">
          <input
            id={id}
            type="number"
            min={spec.min}
            max={spec.max}
            step={1}
            value={this.state.draft ?? String(value)}
            onChange={this.onChange}
            onBlur={this.commit}
            onKeyDown={this.onKeyDown}
          />
          %
        </span>
      </div>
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

  private onSkipCommitHooksChanged = (skipCommitHooks: boolean) =>
    this.props.onCommitOptionsChanged({ skipCommitHooks })

  private onSignOffCommitsChanged = (signOffCommits: boolean) =>
    this.props.onCommitOptionsChanged({ signOffCommits })

  private onAllowEmptyCommitChanged = (allowEmptyCommit: boolean) =>
    this.props.onCommitOptionsChanged({ allowEmptyCommit })

  private onBlockAICoAuthorChanged = (block: boolean) =>
    this.props.dispatcher.setBlockAICoAuthorCommits(block)

  private onAutoFitChanged = (enabled: boolean) =>
    this.props.dispatcher.setAutoFitWindowToScreen(enabled)

  private onLayoutSizeChanged = (key: keyof ILayoutSizes, value: number) =>
    this.props.dispatcher.setLayoutSizes({ [key]: value })

  private onResetSizes = () =>
    this.props.dispatcher.setLayoutSizes(DefaultLayoutSizes)

  private renderSize = (spec: ILayoutSizeSpec) => (
    <SettingPercent
      key={spec.key}
      spec={spec}
      value={this.props.layoutSizes[spec.key]}
      onChange={this.onLayoutSizeChanged}
    />
  )

  private onResetLayout = () => {
    this.setState({ dropdownState: 'closed' })
    this.props.dispatcher.resetToolbarLayout()
  }

  private renderFoldout = () => {
    const { hideWhitespaceInDiff, commitOptions } = this.props
    return (
      <div className="toolbar-settings-foldout">
        <div className="toolbar-settings-title">Diff</div>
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
        <div className="toolbar-settings-separator" />
        <div className="toolbar-settings-title">Commit</div>
        <SettingSwitch
          label="Push after committing"
          checked={commitOptions?.pushAfterCommit === true}
          disabled={commitOptions?.canPushAfterCommit !== true}
          onChange={this.props.onPushAfterCommitChanged}
        />
        <SettingSwitch
          label="Bypass commit hooks"
          checked={commitOptions?.skipCommitHooks === true}
          disabled={commitOptions === null}
          onChange={this.onSkipCommitHooksChanged}
        />
        <SettingSwitch
          label="Add Signed-off-by"
          checked={commitOptions?.signOffCommits === true}
          disabled={commitOptions === null}
          onChange={this.onSignOffCommitsChanged}
        />
        <SettingSwitch
          label="Allow empty commit"
          checked={commitOptions?.allowEmptyCommit === true}
          disabled={commitOptions === null}
          onChange={this.onAllowEmptyCommitChanged}
        />
        <SettingSwitch
          label="Block AI co-authors"
          checked={this.props.blockAICoAuthorCommits}
          onChange={this.onBlockAICoAuthorChanged}
        />
        <div className="toolbar-settings-separator" />
        <div className="toolbar-settings-title">Window</div>
        <SettingSwitch
          label="Fit window to each screen"
          checked={this.props.autoFitWindowToScreen}
          onChange={this.onAutoFitChanged}
        />
        <div className="toolbar-settings-separator" />
        <div className="toolbar-settings-title">Layout</div>
        <button className="toolbar-settings-row" onClick={this.onResetLayout}>
          <span className="toolbar-settings-label">
            {__DARWIN__ ? 'Reset Toolbar Layout' : 'Reset toolbar layout'}
          </span>
          <Octicon className="toolbar-settings-icon" symbol={octicons.sync} />
        </button>
        <div className="toolbar-settings-separator" />
        <div className="toolbar-settings-title">Sizes</div>
        {LayoutSizeSpecs.map(this.renderSize)}
        <button className="toolbar-settings-row" onClick={this.onResetSizes}>
          <span className="toolbar-settings-label">
            {__DARWIN__ ? 'Default Sizes' : 'Default sizes'}
          </span>
          <Octicon
            className="toolbar-settings-icon"
            symbol={octicons.screenNormal}
          />
        </button>
        <div className="toolbar-settings-hint">
          % of the screen. Applied by Reset Toolbar Layout.
        </div>
        <div className="toolbar-settings-separator" />
        <div className="toolbar-settings-version">
          {getName()} {getVersion()}
          {__DEV__ ? ` (${__SHA__.substring(0, 7)})` : ''}
        </div>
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
