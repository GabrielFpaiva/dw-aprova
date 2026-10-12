import { describe, expect, it } from 'bun:test'
import { mudancas, paraSaida } from './mudancas'

const TUDO = { codigo: true, api: true, site: true, workflows: true }
const NADA = { codigo: false, api: false, site: false, workflows: false }

describe('mudancas', () => {
	it('push na main roda tudo, qualquer que seja o diff: o release depende do CI completo do commit', () => {
		expect(mudancas('push', ['docs/BACKLOG.md'])).toEqual(TUDO)
		expect(mudancas('push', [])).toEqual(TUDO)
	})

	it('PR só de docs, markdown, desenho ou skill não roda nada além do próprio filtro', () => {
		expect(
			mudancas('pull_request', [
				'docs/BACKLOG.md',
				'docs/superpowers/specs/2026-09-30-task-38-ci-sem-runner-design.md',
				'README.md',
				'CLAUDE.md',
				'packages/site/README.md',
				'design/dw-hub.pen',
				'design/telas/AUSgi.png',
				'.claude/skills/revisar-pr/SKILL.md',
				'docs/consulta-aceites.sql',
				'.claude/settings.json',
			]),
		).toEqual(NADA)
	})

	it('PR sem arquivo nenhum (diff vazio) não roda nada', () => {
		expect(mudancas('pull_request', [])).toEqual(NADA)
	})

	it('PR só do site roda o verify e o celular, sem o Docker da API', () => {
		expect(mudancas('pull_request', ['packages/site/components/hub/Botao.tsx'])).toEqual({
			codigo: true,
			api: false,
			site: true,
			workflows: false,
		})
	})

	it('PR só da API roda o verify e o Docker, sem o celular', () => {
		expect(mudancas('pull_request', ['packages/api/src/jornada/entities/Jornada.ts'])).toEqual({
			codigo: true,
			api: true,
			site: false,
			workflows: false,
		})
	})

	it('o Dockerfile, os manifestos que ele copia e o .dockerignore (que decide o contexto) ligam o Docker', () => {
		for (const arquivo of [
			'packages/api/Dockerfile',
			'bun.lock',
			'package.json',
			'nx.json',
			'tsconfig.json',
			'packages/site/package.json',
			'.dockerignore',
		])
			expect(mudancas('pull_request', [arquivo]).api).toBe(true)
	})

	it('o lockfile e o package.json da raiz também ligam o celular (mudam o que o Storybook instala)', () => {
		expect(mudancas('pull_request', ['bun.lock']).site).toBe(true)
		expect(mudancas('pull_request', ['package.json']).site).toBe(true)
	})

	it('mudar um workflow roda tudo, para o próprio CI ser exercido na PR', () => {
		expect(mudancas('pull_request', ['.github/workflows/ci.yml'])).toEqual(TUDO)
	})

	it('arquivo de código fora de packages (biome, scripts da régua) roda o verify', () => {
		expect(mudancas('pull_request', ['biome.jsonc']).codigo).toBe(true)
		expect(mudancas('pull_request', ['scripts/fidelity/run.ts']).codigo).toBe(true)
		expect(mudancas('pull_request', ['supabase/config.toml']).codigo).toBe(true)
	})

	it('markdown dentro de código não conta como código', () => {
		expect(mudancas('pull_request', ['packages/api/src/jornada/LEIA.md'])).toEqual(NADA)
	})

	it('evento desconhecido roda tudo (na dúvida, verifica)', () => {
		expect(mudancas('workflow_dispatch', ['docs/x.md'])).toEqual(TUDO)
	})
})

describe('paraSaida', () => {
	it('escreve no formato do $GITHUB_OUTPUT, uma chave por linha', () => {
		expect(paraSaida({ codigo: true, api: false, site: true, workflows: false })).toBe(
			'codigo=true\napi=false\nsite=true\nworkflows=false\n',
		)
	})
})
