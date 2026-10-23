import { describe, expect, spyOn, test } from 'bun:test'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
	exportarPelaCli,
	findNode,
	lerSaida,
	linhaDoExport,
	prune,
	rodarCli,
} from '../../scripts/fidelity/pen'

const doc = { children: [{ id: 'a', children: [{ id: 'b', children: [{ id: 'c' }] }] }] }

// Bytes crus de um Bun.spawn em pipe da CLI `pen` 0.3.12 com K7gs1h e NAOEXISTE: stdout seguido de stderr.
const saida = readFileSync(`${import.meta.dir}/fixtures/saida-do-pen.txt`, 'utf8')

describe('pen', () => {
	test('acha nó em qualquer profundidade', () => {
		expect(findNode(doc, 'c')).toEqual({ id: 'c' })
		expect(findNode(doc, 'zz')).toBeNull()
	})

	test('prune corta a árvore e diz quantos filhos sumiram', () => {
		expect(prune(doc.children[0] as never, 0).children).toEqual(['… 1 filho(s)'] as never)
		expect(prune(doc.children[0] as never, 1).children?.[0]?.children).toEqual(['… 1 filho(s)'] as never)
	})
})

describe('linhaDoExport', () => {
	test('png: a forma medida, com scale 1', () => {
		expect(linhaDoExport(['K7gs1h'], 'png', 'C:/x/alvos')).toBe(
			`execute(${JSON.stringify({ input: 'Export(["K7gs1h"],"png","C:/x/alvos",{scale:1})' })})`,
		)
	})

	test('html-tailwind: a forma medida, sem scale', () => {
		expect(linhaDoExport(['K7gs1h'], 'html-tailwind', 'C:/x/k.html')).toBe(
			`execute(${JSON.stringify({ input: 'Export(["K7gs1h"],"html-tailwind","C:/x/k.html")' })})`,
		)
	})

	test('caminho com \\, espaço, apóstrofo e acento sai numa linha só, com /', () => {
		const linha = linhaDoExport(['a'], 'png', "C:\\x\\Dona d'Ávila ção")
		expect(linha).toContain("C:/x/Dona d'Ávila ção")
		expect(linha).not.toContain('\\\\')
		expect(linha).not.toMatch(/[\n\r]/)
		const { input } = JSON.parse(linha.slice('execute('.length, -1)) as { input: string }
		expect(input).toBe(`Export(["a"],"png","C:/x/Dona d'Ávila ção",{scale:1})`)
	})
})

describe('lerSaida', () => {
	const ids = ['K7gs1h', 'NAOEXISTE', 'SEMRESPOSTA', 'K7gs']
	for (const [nome, texto] of [
		['LF', saida],
		['CRLF', saida.replace(/\n/g, '\r\n')],
	] as const) {
		test(`o fixture da CLI real (${nome}): ok, erro com o motivo, sem resposta e prefixo não casa`, () => {
			const r = lerSaida(texto, ids)
			expect([...r.keys()]).toEqual(ids)
			expect(r.get('K7gs1h')).toEqual({ ok: true })
			const erro = r.get('NAOEXISTE')
			expect(erro?.ok).toBe(false)
			expect(erro && !erro.ok && erro.motivo).toContain('Failed to find a node with id NAOEXISTE')
			expect(r.get('SEMRESPOSTA')).toEqual({ ok: false, motivo: 'sem resposta da CLI' })
			expect(r.get('K7gs')).toEqual({ ok: false, motivo: 'sem resposta da CLI' })
		})
	}

	test('erro vence Exported no mesmo id', () => {
		const texto =
			'Exported /C:/x/A1.png\n[ERROR] falhou Export(["A1"],"png","C:/x"): Failed to find a node with id A1\n'
		const r = lerSaida(texto, ['A1'])
		expect(r.get('A1')?.ok).toBe(false)
	})

	test('erro de outro tipo leva a linha [ERROR] dele', () => {
		const r = lerSaida('[ERROR] Export(["A1"],"png","C:/x") quebrou: disco cheio\n', ['A1'])
		expect(r.get('A1')).toEqual({
			ok: false,
			motivo: '[ERROR] Export(["A1"],"png","C:/x") quebrou: disco cheio',
		})
	})

	test('html: a linha Exported casa o nome inteiro do .html', () => {
		const r = lerSaida('Exported /C:/x/K7gs1h.html\n', ['K7gs1h', 'K7gs'])
		expect(r.get('K7gs1h')).toEqual({ ok: true })
		expect(r.get('K7gs')?.ok).toBe(false)
	})
})

describe('exportarPelaCli: a CLI sai ≠ 0', () => {
	const fixtures = `${import.meta.dir}/fixtures`
	// O roteiro da CLI falsa vai em `falso.json` ao lado do `--in`; tudo numa pasta temporária, nunca design/telas.
	const rodar = async (
		ids: string[],
		roteiro: { ok?: string[]; erroPorId?: string; erroGeral?: string; codigo?: number },
	) => {
		const base = mkdtempSync(join(tmpdir(), 'pen-103-'))
		const config = { pen: join(base, 'x.pen'), outDir: join(base, 'out'), targetsDir: join(base, 'alvos') }
		writeFileSync(join(base, 'falso.json'), JSON.stringify(roteiro))
		const penBin = process.env.PEN_BIN
		process.env.PEN_BIN = `${fixtures}/pen-falso.cmd`
		const linhas: string[] = []
		const log = spyOn(console, 'log').mockImplementation((...a: unknown[]) => void linhas.push(a.join(' ')))
		try {
			const retorno = await exportarPelaCli(config as never, 'png', ids, id =>
				join(config.targetsDir, `${id}.png`),
			)
			const copiados = existsSync(config.targetsDir) ? readdirSync(config.targetsDir).sort() : []
			return { retorno, linhas, copiados }
		} catch (error) {
			return { erro: (error as Error).message, linhas, copiados: [] as string[] }
		} finally {
			log.mockRestore()
			if (penBin === undefined) delete process.env.PEN_BIN
			else process.env.PEN_BIN = penBin
			rmSync(base, { recursive: true, force: true })
		}
	}
	const t = test.if(process.platform === 'win32')

	t('sai 2 depois de gravar A: ✓ A copiado, ✗ B com o [ERROR] dele, e o comando falha', async () => {
		const r = await rodar(['A', 'B'], { ok: ['A'], erroPorId: 'Failed to find a node with id B' })
		expect(r.erro).toBeUndefined()
		expect(r.linhas).toEqual(['✓ A', '✗ B — Failed to find a node with id B'])
		expect(r.copiados).toEqual(['A.png'])
		expect(r.retorno).toBe(1)
	})

	t('sai 2 depois de gravar tudo: todos ✓, copiados, e o comando falha mesmo assim', async () => {
		const r = await rodar(['A'], { ok: ['A'] })
		expect(r.linhas).toEqual(['✓ A'])
		expect(r.copiados).toEqual(['A.png'])
		expect(r.retorno).toBeGreaterThan(0)
	})

	t('sai 2 com A ok e B sem resposta: B leva as linhas [ERROR] da sessão', async () => {
		const r = await rodar(['A', 'B'], { ok: ['A'], erroGeral: 'sessão caiu' })
		expect(r.linhas).toEqual(['✓ A', '✗ B — [ERROR] sessão caiu'])
		expect(r.retorno).toBe(1)
	})

	t('sai 2 com A ok e B sem resposta nem [ERROR]: B leva "pen saiu com código 2"', async () => {
		const r = await rodar(['A', 'B'], { ok: ['A'] })
		expect(r.linhas).toEqual(['✓ A', '✗ B — pen saiu com código 2'])
	})

	t('sai 2 sem nenhum ok: lança com o [ERROR] literal, nada copiado', async () => {
		const r = await rodar(['A'], { erroGeral: 'Authentication required, rode pen login' })
		expect(r.erro).toBe('[ERROR] Authentication required, rode pen login')
		expect(r.copiados).toEqual([])
	})

	t('sai 2 sem nenhum ok e sem [ERROR]: pen saiu com código 2', async () => {
		const r = await rodar(['A'], {})
		expect(r.erro).toBe('pen saiu com código 2')
	})

	t(
		'sai 0 com A ok e B sem resposta: B é ✗ "sem resposta da CLI" (o caminho do código 0 não muda)',
		async () => {
			const r = await rodar(['A', 'B'], { ok: ['A'], codigo: 0 })
			expect(r.linhas).toEqual(['✓ A', '✗ B — sem resposta da CLI'])
			expect(r.retorno).toBe(1)
		},
	)
})

describe('rodarCli', () => {
	test.if(process.platform === 'win32')(
		'o prazo mata a árvore: nenhum node.exe com o marcador fica',
		async () => {
			const marcador = 'marcador-103'
			// Sem `=>`: o cmd.exe leria o `>` como redirecionamento e o node morreria na hora.
			const script = 'setTimeout(function(){},60000)'
			const r = await rodarCli(['cmd', '/c', 'node', '-e', script, marcador], [], 1500)
			expect(r.estourou).toBe(true)
			await Bun.sleep(500)
			const vivos = Bun.spawnSync([
				'powershell',
				'-NoProfile',
				'-Command',
				`Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${marcador}*' -and $_.Name -eq 'node.exe' } | ForEach-Object { $_.ProcessId }`,
			])
				.stdout.toString()
				.trim()
			expect(vivos).toBe('')
		},
		15_000,
	)

	test('comando que não existe: a dica de instalação', async () => {
		const erro = await rodarCli(['pen-que-nao-existe-103'], [], 5000).then(
			() => null,
			(e: Error) => e,
		)
		expect(erro?.message).toBe('pen não encontrado: npm i -g @pen.dev/cli (ou PEN_BIN)')
	})
})
