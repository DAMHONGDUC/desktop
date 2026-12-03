/**
 * A development build runs on the release app's data: its repository list,
 * settings and saved credentials. Start the development build with
 * DESKTOP_USE_RELEASE_DATA=0 to give it a data folder of its own.
 *
 * Quit the release app first. Both apps on one data folder at once can
 * corrupt it; the single-instance lock (keyed by the data folder) makes the
 * development build quit if the release app is already running.
 */

/** The release app's data folder name, under the OS app-data folder. */
export const ReleaseDataFolderName = 'Custom GitHub'

/** Whether this build should read and write the release app's data. */
export function usesReleaseData(): boolean {
  return __DEV__ && process.env.DESKTOP_USE_RELEASE_DATA !== '0'
}

/**
 * Whether stored credentials should use the development key names
 * ("GitHub Desktop Dev - …") rather than the release ones.
 */
export function usesDevelopmentCredentialKeys(): boolean {
  return __DEV__ && !usesReleaseData()
}
