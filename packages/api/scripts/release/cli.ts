import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { HttpApiProbe } from './api'
import { parseConfig } from './config'
import { PostgresDatabase } from './database'
import { MigrationFiles } from './files'
import { githubCiPassed, githubMainTip } from './github'
import { release } from './release'
import { RenderClient } from './render'
import { exitCode, summarize, summarizeError } from './summary'

const MIGRATIONS = join(import.meta.dir, '../../src/shared/db/drizzle/migrations')

async function main(): Promise<number> {
	const config = parseConfig(process.env)
	const database = new PostgresDatabase(config.databaseUrl, MIGRATIONS)
	try {
		const result = await release(
			{
				database,
				render: new RenderClient({ apiKey: config.renderApiKey, serviceId: config.renderServiceId }),
				api: new HttpApiProbe(config.apiBaseUrl),
				files: new MigrationFiles(MIGRATIONS),
				isLatest: async commit =>
					(await githubMainTip(config.githubRepository, config.githubToken)) === commit,
				ciPassed: commit => githubCiPassed(config.githubRepository, config.githubToken, commit),
				log: line => console.log(line),
				now: () => Date.now(),
				sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
			},
			{ commit: config.commit, dryRun: config.dryRun, approveHold: config.approveHold },
		)
		const text = summarize(result, config.commit)
		console.log(text)
		writeSummary(text)
		return exitCode(result)
	} finally {
		await database.close()
	}
}

function writeSummary(text: string): void {
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
}

process.exit(
	await main().catch(error => {
		const message = error instanceof Error ? error.message : String(error)
		console.error(message)
		writeSummary(summarizeError(message))
		return 1
	}),
)
