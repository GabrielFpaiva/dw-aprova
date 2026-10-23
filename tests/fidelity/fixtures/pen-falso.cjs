// CLI `pen` falsa dos testes: lê as linhas `execute` do stdin, grava `<pasta>/<id>.png` e imprime `Exported`
// para os ids de `ok`; os outros ids ficam sem resposta, ou levam o `[ERROR]` do Export deles com `erroPorId`.
// `erroGeral` imprime uma linha `[ERROR]` sem id (como o login). Sai com `codigo` (padrão 2).
// O roteiro vem de `falso.json`, ao lado do `--in` (o Bun.spawn não leva o process.env mexido em runtime).
// Em node: o `pen` real também é node, e o shim .cmd o chama.
const { readFileSync, writeFileSync } = require('node:fs')
const { dirname, join } = require('node:path')

const entrada = process.argv[process.argv.indexOf('--in') + 1]
const roteiro = JSON.parse(readFileSync(join(dirname(entrada), 'falso.json'), 'utf8'))
const ok = new Set(roteiro.ok ?? [])
let texto = ''
try {
	texto = readFileSync(0, 'utf8')
} catch {
	// sem stdin
}
if (roteiro.erroGeral) console.error(`[ERROR] ${roteiro.erroGeral}`)
for (const linha of texto.split('\n')) {
	if (!linha.startsWith('execute(')) continue
	const { input } = JSON.parse(linha.slice('execute('.length, -1))
	const m = /^Export\((\[.*?\]),"png","(.*?)",\{scale:1\}\)$/.exec(input)
	const id = JSON.parse(m?.[1] ?? '[]')[0] ?? ''
	if (ok.has(id)) {
		writeFileSync(`${m?.[2]}/${id}.png`, 'png')
		console.log(`Exported /${m?.[2]}/${id}.png`)
	} else if (roteiro.erroPorId) {
		console.error(`[ERROR] Export(["${id}"],"png","x") falhou: ${roteiro.erroPorId}`)
	}
}
// exitCode, não exit(): o exit() corta a saída que ainda está no pipe
process.exitCode = roteiro.codigo ?? 2
