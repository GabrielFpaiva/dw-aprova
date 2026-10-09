import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Journal } from './pending'
import type { Files } from './release'

export class MigrationFiles implements Files {
	constructor(private folder: string) {}

	journal(): Journal {
		return JSON.parse(readFileSync(join(this.folder, 'meta', '_journal.json'), 'utf8')) as Journal
	}

	migrationSql(tag: string): string {
		return readFileSync(join(this.folder, `${tag}.sql`), 'utf8')
	}
}
