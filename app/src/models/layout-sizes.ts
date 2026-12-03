/**
 * The window's size when fitted to its screen (Reset Layout, a window moved
 * to another screen), set in the toolbar gear's Sizes group: each a
 * percentage of the screen.
 */
export interface ILayoutSizes {
  /** The window's width, % of the screen. */
  readonly windowWidth: number
  /** The window's height, % of the screen. */
  readonly windowHeight: number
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
]

export const DefaultLayoutSizes: ILayoutSizes = {
  windowWidth: 70,
  windowHeight: 80,
}

/**
 * Sizes kept within their ranges, whole numbers, with anything missing or
 * not a number taken from the defaults.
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
  return result
}

/** A percentage of a width, in whole pixels. */
export function percentOf(percent: number, width: number) {
  return Math.round((width * percent) / 100)
}
