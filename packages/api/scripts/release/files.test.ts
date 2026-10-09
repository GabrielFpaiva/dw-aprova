import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MigrationFiles } from './files'
import { writeMigrations } from './testing/migrations-folder'

describe('MigrationFiles', () => {
	let pasta: string

	beforeEach(() => {
		pasta = mkdtempSync(join(tmpdir(), 'release-files-'))
	})

	afterEach(() => {
		rmSync(pasta, { recursive: true, force: true })
	})

	it('lê o journal e o SQL de cada migration do disco', () => {
		writeMigrations(pasta, [
			{ tag: '0000_base', sql: 'CREATE TABLE a (id int);' },
			{ tag: '0001_extra', sql: 'ALTER TABLE a ADD COLUMN b text;' },
		])
		const files = new MigrationFiles(pasta)
		expect(files.journal().entries.map(e => e.tag)).toEqual(['0000_base', '0001_extra'])
		expect(files.migrationSql('0001_extra')).toBe('ALTER TABLE a ADD COLUMN b text;')
	})
})
