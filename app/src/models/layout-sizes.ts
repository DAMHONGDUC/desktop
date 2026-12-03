/**
 * The sizes a user sets in the toolbar gear's Sizes group, each a percentage:
 * the window's of its screen, the panes' of the window. They're applied the
 * next time each size is laid out afresh (Reset Layout, a double-click on a
 * divider, a window fitted to a screen); a size dragged by hand stays as it
 * was dragged.
 */
export interface ILayoutSizes {
  /** The window's width when fitted to its screen, % of the screen. */
  readonly windowWidth: number
  /** The window's height when fitted to its screen, % of the screen. */
  readonly windowHeight: number
  /** The sidebar's default width, % of the window. */
  readonly sidebar: number
  /** How wide the sidebar can be dragged, % of the window. */
  readonly sidebarMax: number
  /** How narrow the Branches popup gets, % of the window. */
  readonly branchFoldout: number
  /** The default width of the file lists in History and stashes, % of the window. */
  readonly fileList: number
}

/** One size's label, and the range a user can set it in. */
export interface ILayoutSizeSpec {
  readonly key: keyof ILayoutSizes
  readonly label: string
  readonly min: number
  readonly max: number
}

export const LayoutSizeSpecs: ReadonlyArray<ILayoutSizeSpec> = [
  { key: 'windowWidth', label: 'Window width', min: 40, max: 100 },
  { key: 'windowHeight', label: 'Window height', min: 40, max: 100 },
  { key: 'sidebar', label: 'Sidebar', min: 15, max: 60 },
  { key: 'sidebarMax', label: 'Sidebar at most', min: 20, max: 70 },
  { key: 'branchFoldout', label: 'Branches popup', min: 25, max: 80 },
  { key: 'fileList', label: 'File list', min: 15, max: 60 },
]

/** About the fixed sizes this fork had before, in a 1058px window. */
export const DefaultLayoutSizes: ILayoutSizes = {
  windowWidth: 70,
  windowHeight: 80,
  sidebar: 33,
  sidebarMax: 42,
  branchFoldout: 40,
  fileList: 24,
}

/**
 * Sizes kept within their ranges, whole numbers, with anything missing or
 * not a number taken from the defaults; the sidebar's maximum is never
 * below its default.
 */
export function normalizeLayoutSizes(
  sizes: Partial<Record<keyof ILayoutSizes, unknown>>
): ILayoutSizes {
  const result: Record<keyof ILayoutSizes, number> = { ...DefaultLayoutSizes }
  for (const { key, min, max } of LayoutSizeSpecs) {
    const value = sizes[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = Math.min(max, Math.max(min, Math.round(value)))
    }
  }
  result.sidebarMax = Math.max(result.sidebarMax, result.sidebar)
  return result
}

/** A percentage of a width, in whole pixels. */
export function percentOf(percent: number, width: number) {
  return Math.round((width * percent) / 100)
}
