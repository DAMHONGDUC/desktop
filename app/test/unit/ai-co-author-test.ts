import { describe, it } from 'node:test'
import assert from 'node:assert'
import { findAICoAuthors, isAICoAuthor } from '../../src/lib/ai-co-author'

describe('ai-co-author', () => {
  it('recognizes AI tools and bots', () => {
    for (const coAuthor of [
      'Claude Opus 5.5 <noreply@anthropic.com>',
      'Copilot <175728472+Copilot@users.noreply.github.com>',
      'ChatGPT <noreply@openai.com>',
      'Cursor Agent <cursoragent@cursor.com>',
      'dependabot[bot] <support@github.com>',
      'Gemini <gemini@google.com>',
    ]) {
      assert.equal(isAICoAuthor(coAuthor), true, coAuthor)
    }
  })

  it('leaves people alone', () => {
    for (const coAuthor of [
      'Dam Hong Duc <duc@example.com>',
      'Claudia Nguyen <claudia@example.com>',
      'Ann Pilot <ann@example.com>',
    ]) {
      assert.equal(isAICoAuthor(coAuthor), false, coAuthor)
    }
  })

  it('finds AI co-authors in the message and in the trailers', () => {
    const description =
      'Body text.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nco-authored-by: Jane <jane@example.com>'
    const trailers = [
      { token: 'Co-authored-by', value: 'Copilot <copilot@github.com>' },
      { token: 'Co-authored-by', value: 'Bob <bob@example.com>' },
      { token: 'Signed-off-by', value: 'Claude <noreply@anthropic.com>' },
    ]

    assert.deepStrictEqual(findAICoAuthors('feat: x', description, trailers), [
      'Claude Opus 5.5 <noreply@anthropic.com>',
      'Copilot <copilot@github.com>',
    ])
  })

  it('finds nothing in an ordinary commit', () => {
    assert.deepStrictEqual(
      findAICoAuthors('fix: y', 'Mentions Claude in prose only.'),
      []
    )
  })
})
