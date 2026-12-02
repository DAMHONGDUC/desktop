import { ITrailer } from './git/interpret-trailers'

/**
 * Names and addresses that mark a co-author as an AI tool or bot rather than
 * a person: assistants, coding agents and their noreply accounts.
 */
const AIIdentity =
  /\b(claude|anthropic|copilot|openai|chatgpt|gpt-?\d|gemini|codex|cursor ?agent|devin|aider|windsurf|codeium|tabnine|codewhisperer|amazon q)\b|\[bot\]/i

const CoAuthorLine = /^\s*co-authored-by\s*:\s*(.+?)\s*$/gim

/** Whether a co-author (`Name <email>`) is an AI tool rather than a person. */
export function isAICoAuthor(coAuthor: string) {
  return AIIdentity.test(coAuthor)
}

/**
 * The AI co-authors a commit would carry, from Co-Authored-By lines written
 * in its message and from the trailers Desktop adds to it.
 */
export function findAICoAuthors(
  summary: string,
  description: string | null,
  trailers: ReadonlyArray<ITrailer> = []
): ReadonlyArray<string> {
  const message = `${summary}\n\n${description ?? ''}`
  const fromMessage = [...message.matchAll(CoAuthorLine)].map(m => m[1])
  const fromTrailers = trailers
    .filter(t => t.token.toLowerCase() === 'co-authored-by')
    .map(t => t.value.trim())

  return [...fromMessage, ...fromTrailers].filter(isAICoAuthor)
}
