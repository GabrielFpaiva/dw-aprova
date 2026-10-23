// CLI `pen` falsa dos testes: lê as linhas `execute` do stdin, grava `<pasta>/<id>.png` (ou, em
// "html-tailwind", o arquivo pedido) e imprime `Exported` para os ids de `ok`; os outros ids ficam sem resposta, ou levam o `[ERROR]` do Export deles com `erroPorId`.
// `erroGeral` imprime uma linha `[ERROR]` sem id (como o login). Sai com `codigo` (padrão 2).
// O roteiro vem de `falso.json`, ao lado do `--in` (o Bun.spawn não leva o process.env mexido em runtime).
// Em node: o `pen` real também é node, e o shim .cmd o chama.
const { readFileSync, writeFileSync } = require('node:fs')
const { dirname, join } = require('node:path')

const entrada = process.argv[process.argv.indexOf('--in') + 1]
const roteiro = JSON.parse(readFileSync(join(dirname(entrada), 'falso.json'), 'utf8'))
const ok = new Set(roteiro.ok ?? [])
// `erroPorId`: um texto para todo id sem ok, ou um objeto { id: texto } só para os ids citados.
const erroDoId = id => (typeof roteiro.erroPorId === 'object' ? roteiro.erroPorId?.[id] : roteiro.erroPorId)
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
	const h = /^Export\((\[.*?\]),"html-tailwind","(.*?)"\)$/.exec(input)
	const id = JSON.parse(m?.[1] ?? h?.[1] ?? '[]')[0] ?? ''
	if (ok.has(id)) {
		const arquivo = h ? h[2] : `${m?.[2]}/${id}.png`
		writeFileSync(arquivo, h ? '<html>' : 'png')
		console.log(`Exported /${arquivo}`)
	} else if (erroDoId(id)) {
		console.error(`[ERROR] Export(["${id}"],"${h ? 'html-tailwind' : 'png'}","x") falhou: ${erroDoId(id)}`)
	}
}
// exitCode, não exit(): o exit() corta a saída que ainda está no pipe
process.exitCode = roteiro.codigo ?? 2
