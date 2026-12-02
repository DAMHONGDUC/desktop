import { app } from 'electron'
import * as Path from 'path'
import { ReleaseDataFolderName, usesReleaseData } from '../lib/release-data'

// Imported first by main.ts, so the data folder is switched before anything
// (logging included) resolves a path under it. See lib/release-data.ts.
if (usesReleaseData()) {
  app.setPath(
    'userData',
    Path.join(app.getPath('appData'), ReleaseDataFolderName)
  )
}
