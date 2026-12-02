import { Account } from '../models/account'
import { usesDevelopmentCredentialKeys } from './release-data'

/** Get the auth key for the user. */
export function getKeyForAccount(account: Account): string {
  return getKeyForEndpoint(account.endpoint)
}

/** Get the auth key for the endpoint. */
export function getKeyForEndpoint(endpoint: string): string {
  const appName = usesDevelopmentCredentialKeys()
    ? 'GitHub Desktop Dev'
    : 'GitHub'

  return `${appName} - ${endpoint}`
}
