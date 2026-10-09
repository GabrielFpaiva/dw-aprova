import { assertProductionDatabase } from './guard'

export interface Config {
	databaseUrl: string
	renderApiKey: string
	renderServiceId: string
	apiBaseUrl: string
	githubRepository: string
	githubToken: string
	commit: string
	dryRun: boolean
	approveHold?: string
}

function required(env: Record<string, string | undefined>, name: string): string {
	const value = env[name]?.trim()
	if (!value) throw new Error(`${name} não está definida`)
	return value
}

export function parseConfig(env: Record<string, string | undefined>): Config {
	const dryRun = env.DRY_RUN === 'true'

	const commit = env.COMMIT?.trim() ?? ''
	if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('COMMIT precisa ser o sha completo de 40 caracteres')

	return {
		databaseUrl: assertProductionDatabase(env.RELEASE_DATABASE_URL?.trim()),
		// No dry-run só se lê o banco: as variáveis do Render e da API não são necessárias.
		renderApiKey: dryRun ? (env.RENDER_API_KEY ?? '') : required(env, 'RENDER_API_KEY'),
		renderServiceId: dryRun ? (env.RENDER_SERVICE_ID ?? '') : required(env, 'RENDER_SERVICE_ID'),
		apiBaseUrl: dryRun ? (env.API_BASE_URL ?? '') : required(env, 'API_BASE_URL'),
		githubRepository: dryRun ? (env.GITHUB_REPOSITORY ?? '') : required(env, 'GITHUB_REPOSITORY'),
		githubToken: dryRun ? (env.GITHUB_TOKEN ?? '') : required(env, 'GITHUB_TOKEN'),
		commit,
		dryRun,
		approveHold: env.APPROVE_HOLD?.trim() || undefined,
	}
}
