/**
 * Roda o e2e do app com a trava do Postgres 5437 (`PROTOCOLO.md`): o `seed-app.ts` trunca as tabelas do mesmo banco
 * que a bateria da API e os outros agentes usam. Toma a trava antes do Playwright e solta no fim, também no erro e no
 * Ctrl+C. Os argumentos vão para o `playwright test`.
 *
 *   bun run test:e2e                       # base 3310
 *   APP_E2E_PORTA_BASE=3320 bun run test:e2e
 */
import { mkdirSync, rmdirSync } from 'node:fs'

const TRAVA = '/tmp/dw-aprova-5437.lock'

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

const soltar = () => {
	try {
		rmdirSync(TRAVA)
	} catch {
		// já solta
	}
}

await tomar()
process.on('SIGINT', () => {
	soltar()
	process.exit(130)
})
try {
	const filho = Bun.spawn(['bun', 'x', 'playwright', 'test', ...process.argv.slice(2)], {
		stdio: ['inherit', 'inherit', 'inherit'],
	})
	process.exitCode = await filho.exited
} finally {
	soltar()
	console.log(`e2e: trava ${TRAVA} solta`)
}
