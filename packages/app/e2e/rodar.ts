/**
 * Roda o e2e do app com a trava do Postgres 5437 (`PROTOCOLO.md`): o `seed-app.ts` trunca as tabelas do mesmo banco
 * que a bateria da API e os outros agentes usam. Toma a trava antes do Playwright e a solta no fim, no erro, no
 * Ctrl+C (SIGINT) e no encerramento por tempo (SIGTERM): uma trava presa pararia todos os agentes (review da #285).
 * Os argumentos vão para o `playwright test`.
 *
 *   bun run test:e2e                       # base 3310
 *   APP_E2E_PORTA_BASE=3320 bun run test:e2e
 *
 * A rodada tem prazo (`APP_E2E_PRAZO_MS`, 15 minutos por padrão; a inteira leva menos de 2): em 20/10 uma rodada ficou
 * 18 minutos presa com a trava, e a fila inteira parou. No prazo, o Playwright morre (SIGTERM, e SIGKILL 10 s depois) e a
 * trava sai.
 *
 * `APP_E2E_TRAVA` e `APP_E2E_COMANDO` existem só para o teste deste arquivo (`trava.test.ts`).
 */
import { mkdirSync, rmdirSync } from 'node:fs'

const TRAVA = process.env.APP_E2E_TRAVA ?? '/tmp/dw-aprova-5437.lock'
const COMANDO: string[] = process.env.APP_E2E_COMANDO
	? JSON.parse(process.env.APP_E2E_COMANDO)
	: ['bun', 'x', 'playwright', 'test', ...process.argv.slice(2)]
const PRAZO_MS = Number(process.env.APP_E2E_PRAZO_MS ?? 15 * 60_000)

async function tomar() {
	for (let tentativa = 0; ; tentativa++) {
		try {
			mkdirSync(TRAVA)
			console.log(`e2e: trava ${TRAVA} tomada`)
			return
		} catch (erro) {
			if ((erro as NodeJS.ErrnoException).code !== 'EEXIST') throw erro
			if (tentativa % 6 === 0) console.log(`e2e: esperando a trava ${TRAVA} (outro agente usa o 5437)…`)
			await Bun.sleep(5000)
		}
	}
}

let tomada = false
const soltar = () => {
	if (!tomada) return
	tomada = false
	try {
		rmdirSync(TRAVA)
		console.log(`e2e: trava ${TRAVA} solta`)
	} catch {
		// já solta
	}
}

let filho: ReturnType<typeof Bun.spawn> | undefined
for (const [sinal, codigo] of [
	['SIGINT', 130],
	['SIGTERM', 143],
] as const)
	process.on(sinal, () => {
		filho?.kill(sinal)
		soltar()
		process.exit(codigo)
	})

await tomar()
tomada = true
try {
	filho = Bun.spawn(COMANDO, { stdio: ['inherit', 'inherit', 'inherit'] })
	let estourou = false
	const prazo = setTimeout(() => {
		estourou = true
		console.error(`e2e: a rodada passou de ${PRAZO_MS / 1000} s; encerrando o Playwright e soltando a trava`)
		filho?.kill('SIGTERM')
		setTimeout(() => filho?.kill('SIGKILL'), 10_000).unref()
	}, PRAZO_MS)
	const codigo = await filho.exited
	clearTimeout(prazo)
	process.exitCode = estourou ? 124 : codigo
} finally {
	soltar()
}
