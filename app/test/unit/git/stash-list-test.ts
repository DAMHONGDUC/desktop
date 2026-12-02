import { describe, it, TestContext } from 'node:test'
import assert from 'node:assert'
import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { exec } from 'dugite'
import { Repository } from '../../../src/models/repository'
import { setupEmptyRepository } from '../../helpers/repositories'
import { getStatusOrThrow } from '../../helpers/status'
import {
  applyStash,
  createNamedStash,
  dropStash,
  getAllStashes,
  parseStashMessage,
  popStash,
  renameStash,
} from '../../../src/lib/git/stash-list'
import { createDesktopStashEntry, getStashes } from '../../../src/lib/git/stash'

/** A repository with a.txt and b.txt committed. */
async function setup(t: TestContext) {
  const repository = await setupEmptyRepository(t)
  await writeFile(join(repository.path, 'a.txt'), 'a\n')
  await writeFile(join(repository.path, 'b.txt'), 'b\n')
  await exec(['add', '.'], repository.path)
  await exec(['commit', '-m', 'initial commit'], repository.path)
  return repository
}

const read = (repository: Repository, file: string) =>
  readFile(join(repository.path, file), 'utf8')

/** Change a.txt and stash everything under the given name. */
async function stashChange(repository: Repository, name: string) {
  await writeFile(join(repository.path, 'a.txt'), `${name}\n`)
  const status = await getStatusOrThrow(repository)
  await createNamedStash(repository, name, status.workingDirectory.files, false)
}

describe('git/stash-list', () => {
  describe('parseStashMessage', () => {
    it('reads a named stash', () => {
      assert.deepStrictEqual(parseStashMessage('On main: my work'), {
        branchName: 'main',
        title: 'my work',
        isDesktopEntry: false,
      })
    })

    it('reads an unnamed stash', () => {
      assert.deepStrictEqual(parseStashMessage('WIP on dev: abc1234 Fix it'), {
        branchName: 'dev',
        title: 'abc1234 Fix it',
        isDesktopEntry: false,
      })
    })

    it('reads a Desktop stash, renamed or not', () => {
      assert.deepStrictEqual(
        parseStashMessage('On main: !!GitHub_Desktop<feature/x>'),
        { branchName: 'feature/x', title: '', isDesktopEntry: true }
      )
      assert.deepStrictEqual(
        parseStashMessage('On main: Half done !!GitHub_Desktop<main>'),
        { branchName: 'main', title: 'Half done', isDesktopEntry: true }
      )
    })
  })

  describe('getAllStashes', () => {
    it('returns nothing when there is no stash', async t => {
      assert.deepStrictEqual(await getAllStashes(await setup(t)), [])
    })

    it('lists every stash, newest first, Desktop ones included', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'first')
      await writeFile(join(repository.path, 'b.txt'), 'desktop\n')
      await createDesktopStashEntry(repository, 'master', [])
      await stashChange(repository, 'third')

      const entries = await getAllStashes(repository)
      assert.deepStrictEqual(
        entries.map(e => [e.name, e.title, e.isDesktopEntry, e.branchName]),
        [
          ['refs/stash@{0}', 'third', false, 'master'],
          ['refs/stash@{1}', '', true, 'master'],
          ['refs/stash@{2}', 'first', false, 'master'],
        ]
      )
      assert.ok(Date.now() - entries[0].createdAt.getTime() < 60_000)
    })
  })

  describe('createNamedStash', () => {
    it('stashes just the given files, untracked ones included', async t => {
      const repository = await setup(t)
      await writeFile(join(repository.path, 'a.txt'), 'changed a\n')
      await writeFile(join(repository.path, 'b.txt'), 'changed b\n')
      await writeFile(join(repository.path, 'new.txt'), 'new\n')

      const { files } = (await getStatusOrThrow(repository)).workingDirectory
      const chosen = files.filter(f => f.path !== 'b.txt')
      const created = await createNamedStash(repository, 'two', chosen, true)

      assert.equal(created, true)
      const remaining = (await getStatusOrThrow(repository)).workingDirectory
      assert.deepStrictEqual(
        remaining.files.map(f => f.path),
        ['b.txt']
      )
      assert.equal(await read(repository, 'a.txt'), 'a\n')

      const [entry] = await getAllStashes(repository)
      assert.equal(entry.title, 'two')
      assert.equal(await popStash(repository, entry.stashSha), true)
      assert.equal(await read(repository, 'a.txt'), 'changed a\n')
      assert.equal(await read(repository, 'new.txt'), 'new\n')
    })

    it('returns false when there is nothing to stash', async t => {
      const repository = await setup(t)
      assert.equal(await createNamedStash(repository, 'x', [], false), false)
      assert.deepStrictEqual(await getAllStashes(repository), [])
    })
  })

  describe('renameStash', () => {
    it('renames a stash, keeping every stash in its place', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'one')
      await stashChange(repository, 'two')
      await stashChange(repository, 'three')
      const before = await getAllStashes(repository)

      await renameStash(repository, before[1].stashSha, 'renamed')

      const after = await getAllStashes(repository)
      assert.deepStrictEqual(
        after.map(e => [e.stashSha, e.title]),
        [
          [before[0].stashSha, 'three'],
          [before[1].stashSha, 'renamed'],
          [before[2].stashSha, 'one'],
        ]
      )
    })

    it('keeps a Desktop stash recognizable to Desktop', async t => {
      const repository = await setup(t)
      await writeFile(join(repository.path, 'a.txt'), 'desktop\n')
      await createDesktopStashEntry(repository, 'master', [])
      const [entry] = await getAllStashes(repository)

      await renameStash(repository, entry.stashSha, 'Half done')

      const [renamed] = await getAllStashes(repository)
      assert.equal(renamed.title, 'Half done')
      const { desktopEntries } = await getStashes(repository)
      assert.equal(desktopEntries.length, 1)
      assert.equal(desktopEntries[0].branchName, 'master')
    })

    it('refuses an empty name', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'one')
      const [entry] = await getAllStashes(repository)
      await assert.rejects(() => renameStash(repository, entry.stashSha, ' '))
    })
  })

  describe('applyStash, popStash and dropStash', () => {
    it('applies a stash and keeps it', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'one')
      const [entry] = await getAllStashes(repository)

      assert.equal(await applyStash(repository, entry.stashSha), true)
      assert.equal(await read(repository, 'a.txt'), 'one\n')
      assert.equal((await getAllStashes(repository)).length, 1)
    })

    it('pops a stash that is not the newest', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'one')
      await stashChange(repository, 'two')
      const [newest, older] = await getAllStashes(repository)

      assert.equal(await popStash(repository, older.stashSha), true)
      assert.equal(await read(repository, 'a.txt'), 'one\n')
      const left = await getAllStashes(repository)
      assert.deepStrictEqual(
        left.map(e => e.stashSha),
        [newest.stashSha]
      )
    })

    it('keeps a stash that pops with conflicts', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'stashed')
      await writeFile(join(repository.path, 'a.txt'), 'committed\n')
      await exec(['commit', '-am', 'change a'], repository.path)
      const [entry] = await getAllStashes(repository)

      assert.equal(await popStash(repository, entry.stashSha), false)
      assert.equal((await getAllStashes(repository)).length, 1)
      assert.match(await read(repository, 'a.txt'), /<<<<<<< /)
    })

    it('refuses to apply over local changes it would overwrite', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'stashed')
      await writeFile(join(repository.path, 'a.txt'), 'local\n')
      const [entry] = await getAllStashes(repository)

      await assert.rejects(() => applyStash(repository, entry.stashSha))
      assert.equal(await read(repository, 'a.txt'), 'local\n')
    })

    it('drops a stash', async t => {
      const repository = await setup(t)
      await stashChange(repository, 'one')
      await stashChange(repository, 'two')
      const [newest, older] = await getAllStashes(repository)

      await dropStash(repository, newest.stashSha)

      const left = await getAllStashes(repository)
      assert.deepStrictEqual(
        left.map(e => [e.name, e.stashSha]),
        [['refs/stash@{0}', older.stashSha]]
      )
    })
  })
})
