import * as React from 'react'

import { Repository } from '../../models/repository'
import { Octicon, iconForRepository } from '../octicons'
import * as octicons from '../octicons/octicons.generated'
import { Repositoryish } from './group-repositories'
import { HighlightText } from '../lib/highlight-text'
import { IMatches } from '../../lib/fuzzy-find'
import { IAheadBehind } from '../../models/branch'
import classNames from 'classnames'
import { createObservableRef } from '../lib/observable-ref'
import { Tooltip } from '../lib/tooltip'
import { enableAccessibleListToolTips } from '../../lib/feature-flag'
import { TooltippedContent } from '../lib/tooltipped-content'

interface IRepositoryListItemProps {
  readonly repository: Repositoryish

  /** Does the repository need to be disambiguated in the list? */
  readonly needsDisambiguation: boolean

  /** The characters in the repository name to highlight */
  readonly matches: IMatches

  /** Number of commits this local repo branch is behind or ahead of its remote branch */
  readonly aheadBehind: IAheadBehind | null

  /** Number of uncommitted changes */
  readonly changedFilesCount: number

  /** Submodule paths from .gitmodules; a badge shows when there are any. */
  readonly submodulePaths?: ReadonlyArray<string>

  /** Called when the submodule badge is clicked, to offer opening one. */
  readonly onSubmoduleBadgeClick?: (repository: Repository) => void
}

/** A repository item. */
export class RepositoryListItem extends React.Component<
  IRepositoryListItemProps,
  {}
> {
  private readonly listItemRef = createObservableRef<HTMLDivElement>()

  public render() {
    const repository = this.props.repository
    const gitHubRepo =
      repository instanceof Repository ? repository.gitHubRepository : null
    const hasChanges = this.props.changedFilesCount > 0

    const alias: string | null =
      repository instanceof Repository ? repository.alias : null

    let prefix: string | null = null
    if (this.props.needsDisambiguation && gitHubRepo) {
      prefix = `${gitHubRepo.owner.login}/`
    }

    const classNameList = classNames('name', {
      alias: alias !== null,
    })

    return (
      <div className="repository-list-item" ref={this.listItemRef}>
        <Tooltip
          target={this.listItemRef}
          disabled={enableAccessibleListToolTips()}
        >
          {this.renderTooltip()}
        </Tooltip>

        <Octicon
          className="icon-for-repository"
          symbol={iconForRepository(repository)}
        />

        <div className={classNames(classNameList)}>
          {prefix ? <span className="prefix">{prefix}</span> : null}
          <HighlightText
            text={alias ?? repository.name}
            highlight={this.props.matches.title}
          />
        </div>

        {repository instanceof Repository &&
          this.renderSubmoduleBadge(repository)}

        {repository instanceof Repository &&
          renderRepoIndicators({
            aheadBehind: this.props.aheadBehind,
            hasChanges: hasChanges,
          })}
      </div>
    )
  }

  /**
   * Like Fork's Submodules section: a submodule icon with the count, listing
   * the paths on hover. Clicking it opens the Open Submodule menu instead of
   * selecting the row.
   */
  private renderSubmoduleBadge(repository: Repository) {
    const paths = this.props.submodulePaths ?? []
    if (paths.length === 0) {
      return null
    }
    const tooltip = (
      <>
        <div>
          <strong>
            {paths.length} submodule{paths.length > 1 ? 's' : ''}
          </strong>
        </div>
        {paths.map(p => (
          <div key={p}>{p}</div>
        ))}
      </>
    )
    return (
      <TooltippedContent
        className="submodule-badge"
        tagName="div"
        tooltip={tooltip}
        disabled={enableAccessibleListToolTips()}
      >
        <span
          className="submodule-badge-button"
          role="button"
          aria-label={`${paths.length} submodules, open one`}
          onMouseDown={stopEvent}
          onMouseUp={stopEvent}
          onClick={this.onSubmoduleBadgeClick}
          onKeyDown={this.onSubmoduleBadgeKeyDown}
          // Out of the tab order: the row's context menu (Open Submodule)
          // already gives keyboard users the same choice.
          tabIndex={-1}
        >
          <Octicon symbol={octicons.fileSubmodule} />
          <span className="count">{paths.length}</span>
        </span>
      </TooltippedContent>
    )
  }

  private onSubmoduleBadgeClick = (event: React.MouseEvent) => {
    stopEvent(event)
    const { repository } = this.props
    if (repository instanceof Repository) {
      this.props.onSubmoduleBadgeClick?.(repository)
    }
  }

  private onSubmoduleBadgeKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return
    }
    event.stopPropagation()
    event.preventDefault()
    const { repository } = this.props
    if (repository instanceof Repository) {
      this.props.onSubmoduleBadgeClick?.(repository)
    }
  }

  private renderTooltip() {
    const repo = this.props.repository
    const gitHubRepo = repo instanceof Repository ? repo.gitHubRepository : null
    const alias = repo instanceof Repository ? repo.alias : null
    const realName = gitHubRepo ? gitHubRepo.fullName : repo.name

    return (
      <>
        <div>
          <strong>{realName}</strong>
          {alias && <> ({alias})</>}
        </div>
        <div>{repo.path}</div>
      </>
    )
  }

  public shouldComponentUpdate(nextProps: IRepositoryListItemProps): boolean {
    if (
      nextProps.repository instanceof Repository &&
      this.props.repository instanceof Repository
    ) {
      return (
        nextProps.repository.id !== this.props.repository.id ||
        nextProps.matches !== this.props.matches ||
        nextProps.submodulePaths !== this.props.submodulePaths
      )
    } else {
      return true
    }
  }
}

/** Keep a click on the badge from selecting the row underneath it. */
const stopEvent = (event: React.MouseEvent) => {
  event.stopPropagation()
  event.preventDefault()
}

const renderRepoIndicators: React.FunctionComponent<{
  aheadBehind: IAheadBehind | null
  hasChanges: boolean
}> = props => {
  return (
    <div className="repo-indicators">
      {props.aheadBehind && renderAheadBehindIndicator(props.aheadBehind)}
      {props.hasChanges && renderChangesIndicator()}
    </div>
  )
}

const renderAheadBehindIndicator = (aheadBehind: IAheadBehind) => {
  const { ahead, behind } = aheadBehind
  if (ahead === 0 && behind === 0) {
    return null
  }

  const aheadBehindTooltip =
    'The currently checked out branch is' +
    (behind ? ` ${commitGrammar(behind)} behind ` : '') +
    (behind && ahead ? 'and' : '') +
    (ahead ? ` ${commitGrammar(ahead)} ahead of ` : '') +
    'its tracked branch.'

  return (
    <TooltippedContent
      className="ahead-behind"
      tagName="div"
      tooltip={aheadBehindTooltip}
      disabled={enableAccessibleListToolTips()}
    >
      {ahead > 0 && <Octicon symbol={octicons.arrowUp} />}
      {behind > 0 && <Octicon symbol={octicons.arrowDown} />}
    </TooltippedContent>
  )
}

const renderChangesIndicator = () => {
  return (
    <TooltippedContent
      className="change-indicator-wrapper"
      tooltip="There are uncommitted changes in this repository"
      disabled={enableAccessibleListToolTips()}
    >
      <Octicon symbol={octicons.dotFill} />
    </TooltippedContent>
  )
}

export const commitGrammar = (commitNum: number) =>
  `${commitNum} commit${commitNum > 1 ? 's' : ''}` // english is hard
