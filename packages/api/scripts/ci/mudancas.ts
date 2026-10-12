/**
 * O que uma PR mudou, para o CI rodar só os jobs que importam (task 38). Lê a lista de arquivos do
 * diff da PR e responde quais grupos ligam:
 *
 * - `codigo`: o `verify` (Biome, tsc, testes, e2e). Desliga só quando tudo é docs, markdown, desenho
 *   ou skill — nada disso entra em build ou teste.
 * - `api`: o `docker build` da API. Liga com `packages/api/**` e com os manifestos que o Dockerfile
 *   copia da raiz e do site.
 * - `site`: a suíte do celular (`test:e2e:celular`). Liga com `packages/site/**` e com o que muda a
 *   instalação (lockfile e `package.json` da raiz).
 * - `workflows`: o `actionlint`. Mudar um workflow liga tudo, para a própria PR exercitar o CI.
 *
 * Push na `main` liga tudo, sempre: o release (`release.yml`) só sobe o commit cujo CI de push passou,
 * e um CI com jobs pulados também termina verde. Evento desconhecido também liga tudo.
 *
 * Uso no CI: `git diff --name-only <base>...HEAD | bun scripts/ci/mudancas.ts <evento> >> $GITHUB_OUTPUT`.
 */
export interface Mudancas {
	codigo: boolean
	api: boolean
	site: boolean
	workflows: boolean
}

const TUDO: Mudancas = { codigo: true, api: true, site: true, workflows: true }

/** Fora de build e de teste: o `verify` não tem o que conferir neles. */
function soDocumento(arquivo: string): boolean {
	return (
		arquivo.endsWith('.md') ||
		arquivo.startsWith('docs/') ||
		arquivo.startsWith('design/') ||
		arquivo.startsWith('.claude/')
	)
}

/** O que o `packages/api/Dockerfile` copia além de `packages/api`. */
const MANIFESTOS_DO_DOCKER = new Set([
	'package.json',
	'bun.lock',
	'nx.json',
	'tsconfig.json',
	'packages/site/package.json',
])

/** O que muda a instalação do site sem estar em `packages/site`. */
const MANIFESTOS_DO_SITE = new Set(['package.json', 'bun.lock'])

export function mudancas(evento: string, arquivos: string[]): Mudancas {
	if (evento !== 'pull_request') return TUDO
	const codigo = arquivos.filter(a => !soDocumento(a))
	if (codigo.some(a => a.startsWith('.github/'))) return TUDO
	return {
		codigo: codigo.length > 0,
		api: codigo.some(a => a.startsWith('packages/api/') || MANIFESTOS_DO_DOCKER.has(a)),
		site: codigo.some(a => a.startsWith('packages/site/') || MANIFESTOS_DO_SITE.has(a)),
		workflows: false,
	}
}

/** No formato do `$GITHUB_OUTPUT`. */
export function paraSaida(m: Mudancas): string {
	return `codigo=${m.codigo}\napi=${m.api}\nsite=${m.site}\nworkflows=${m.workflows}\n`
}

if (import.meta.main) {
	const evento = process.argv[2] ?? ''
	const arquivos = (await Bun.stdin.text())
		.split('\n')
		.map(l => l.trim())
		.filter(Boolean)
	const m = mudancas(evento, arquivos)
	process.stdout.write(paraSaida(m))
	console.error(`mudancas (${evento}, ${arquivos.length} arquivo(s)): ${JSON.stringify(m)}`)
}
