import { describe, expect, it } from 'bun:test'
import { parseConfig } from './config'

const COMMIT = 'a'.repeat(40)
const base = {
	RELEASE_DATABASE_URL: 'postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres',
	RENDER_API_KEY: 'rnd_key',
	RENDER_SERVICE_ID: 'srv-1',
	API_BASE_URL: 'https://api.exemplo.com',
	GITHUB_REPOSITORY: 'dono/repo',
	GITHUB_TOKEN: 'ghs_token',
	COMMIT,
}

describe('parseConfig', () => {
	it('lê tudo do ambiente', () => {
		expect(parseConfig({ ...base, DRY_RUN: 'false', APPROVE_HOLD: ' 0064_nova ' })).toEqual({
			databaseUrl: base.RELEASE_DATABASE_URL,
			renderApiKey: 'rnd_key',
			renderServiceId: 'srv-1',
			apiBaseUrl: 'https://api.exemplo.com',
			githubRepository: 'dono/repo',
			githubToken: 'ghs_token',
			commit: COMMIT,
			dryRun: false,
			approveHold: '0064_nova',
		})
	})

	it('approve_hold vazio vira indefinido', () => {
		expect(parseConfig({ ...base, APPROVE_HOLD: '  ' }).approveHold).toBeUndefined()
	})

	it('nunca usa DATABASE_URL, mesmo que exista', () => {
		const { RELEASE_DATABASE_URL: _removida, ...semUrl } = base
		expect(() => parseConfig({ ...semUrl, DATABASE_URL: 'postgres://u:p@db.remoto.com/x' })).toThrow(
			'RELEASE_DATABASE_URL',
		)
	})

	it('recusa banco local', () => {
		expect(() =>
			parseConfig({ ...base, RELEASE_DATABASE_URL: 'postgres://u:p@127.0.0.1:5437/postgres' }),
		).toThrow('local')
	})

	it('exige as variáveis do Render e da API quando não é dry-run, dizendo qual falta', () => {
		for (const nome of [
			'RENDER_API_KEY',
			'RENDER_SERVICE_ID',
			'API_BASE_URL',
			'GITHUB_REPOSITORY',
			'GITHUB_TOKEN',
		] as const) {
			expect(() => parseConfig({ ...base, [nome]: undefined })).toThrow(nome)
		}
	})

	it('no dry-run, só o banco e o commit são necessários', () => {
		const config = parseConfig({
			RELEASE_DATABASE_URL: base.RELEASE_DATABASE_URL,
			COMMIT,
			DRY_RUN: 'true',
		})
		expect(config.dryRun).toBe(true)
		expect(config.renderApiKey).toBe('')
	})

	it('recusa commit que não é um sha completo', () => {
		expect(() => parseConfig({ ...base, COMMIT: 'main' })).toThrow('COMMIT')
		expect(() => parseConfig({ ...base, COMMIT: undefined })).toThrow('COMMIT')
	})
})
