import { describe, expect, spyOn, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
	appPenNaLista,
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
		roteiro: {
			ok?: string[]
			erroPorId?: string | Record<string, string>
			erroGeral?: string
			codigo?: number
		},
		opcoes: {
			formato?: 'png' | 'html-tailwind'
			/** Roda antes da chamada, com o destino de cada id já decidido (pasta de alvos ou `saida.html`). */
			antes?: (config: { targetsDir: string }, saidaHtml: string) => void
			/** Roda depois da chamada, antes de a pasta temporária sumir. */
			depois?: (config: { targetsDir: string }, saidaHtml: string) => unknown
		} = {},
	) => {
		const base = mkdtempSync(join(tmpdir(), 'pen-103-'))
		const config = { pen: join(base, 'x.pen'), outDir: join(base, 'out'), targetsDir: join(base, 'alvos') }
		const saidaHtml = join(base, 'saida.html')
		const formato = opcoes.formato ?? 'png'
		writeFileSync(join(base, 'falso.json'), JSON.stringify(roteiro))
		opcoes.antes?.(config, saidaHtml)
		const penBin = process.env.PEN_BIN
		process.env.PEN_BIN = `${fixtures}/pen-falso.cmd`
		const linhas: string[] = []
		const log = spyOn(console, 'log').mockImplementation((...a: unknown[]) => void linhas.push(a.join(' ')))
		try {
			const retorno = await exportarPelaCli(config as never, formato, ids, id =>
				formato === 'png' ? join(config.targetsDir, `${id}.png`) : saidaHtml,
			)
			const copiados = existsSync(config.targetsDir) ? readdirSync(config.targetsDir).sort() : []
			return { retorno, linhas, copiados, extra: opcoes.depois?.(config, saidaHtml) }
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

	// Classe A: o ✓ vem do `Exported` do id, nunca de o destino já existir (alvo velho de outra rodada).
	t(
		'destino velho de B e B inexistente na CLI: ✗ B, o velho fica como está, e o A ok ao lado é ✓ copiado',
		async () => {
			const r = await rodar(
				['A', 'B'],
				{ ok: ['A'], erroPorId: { B: 'Failed to find a node with id B' }, codigo: 0 },
				{
					antes: config => {
						mkdirSync(config.targetsDir, { recursive: true })
						writeFileSync(join(config.targetsDir, 'B.png'), 'velho')
					},
					depois: config => ({
						b: readFileSync(join(config.targetsDir, 'B.png'), 'utf8'),
						a: readFileSync(join(config.targetsDir, 'A.png'), 'utf8'),
					}),
				},
			)
			expect(r.linhas).toEqual(['✓ A', '✗ B — Failed to find a node with id B'])
			expect(r.extra).toEqual({ b: 'velho', a: 'png' })
			expect(r.retorno).toBe(1)
		},
	)

	t('html ok: a saída é gravada e o retorno é 0', async () => {
		const r = await rodar(
			['A'],
			{ ok: ['A'], codigo: 0 },
			{
				formato: 'html-tailwind',
				depois: (_config, saidaHtml) => readFileSync(saidaHtml, 'utf8'),
			},
		)
		expect(r.linhas).toEqual(['✓ A'])
		expect(r.extra).toBe('<html>')
		expect(r.retorno).toBe(0)
	})

	t('html com id inexistente e a saída velha: ✗, retorno > 0, a saída continua velha', async () => {
		const r = await rodar(
			['B'],
			{ erroPorId: 'Failed to find a node with id B', codigo: 0 },
			{
				formato: 'html-tailwind',
				antes: (_config, saidaHtml) => writeFileSync(saidaHtml, 'velho'),
				depois: (_config, saidaHtml) => readFileSync(saidaHtml, 'utf8'),
			},
		)
		expect(r.linhas).toEqual(['✗ B — Failed to find a node with id B'])
		expect(r.retorno).toBeGreaterThan(0)
		expect(r.extra).toBe('velho')
	})

	// Classe B: o motivo de um id sem resposta não herda o `[ERROR]` de OUTRO id (o `Export([...` é de uma operação).
	t(
		'sai 2, A inexistente, B ok, C sem resposta: o motivo de C é o erro geral, sem o Export de A',
		async () => {
			const r = await rodar(['A', 'B', 'C'], {
				ok: ['B'],
				erroPorId: { A: 'Failed to find a node with id A' },
				erroGeral: 'sessão caiu',
			})
			expect(r.linhas[0]).toBe('✗ A — Failed to find a node with id A')
			expect(r.linhas[1]).toBe('✓ B')
			expect(r.linhas[2]).toContain('sessão caiu')
			expect(r.linhas[2]).not.toContain('Export(["A"]')
		},
	)

	t(
		'sai 2, A inexistente, B ok, C sem resposta e sem erro geral: C leva "pen saiu com código 2"',
		async () => {
			const r = await rodar(['A', 'B', 'C'], {
				ok: ['B'],
				erroPorId: { A: 'Failed to find a node with id A' },
			})
			expect(r.linhas[2]).toBe('✗ C — pen saiu com código 2')
		},
	)
})

// Classe C: o export lê o .pen salvo em disco; com o app Pen aberto o aviso diz para salvar antes.
describe('appPenNaLista', () => {
	const tasklistComPen =
		'Pen.exe                      12345 Console                    1    210.332 K\r\nPen.exe                      12399 Console                    1     80.100 K\r\n'
	const tasklistSemPen = 'INFO: No tasks are running which match the specified criteria.\r\n'

	test('win32: Pen.exe na saída do tasklist → aberto', () => {
		expect(appPenNaLista(tasklistComPen, 'win32')).toBe(true)
	})
	test('win32: "INFO: No tasks are running…" → fechado', () => {
		expect(appPenNaLista(tasklistSemPen, 'win32')).toBe(false)
		expect(appPenNaLista('', 'win32')).toBe(false)
	})
	test('darwin: pid do pgrep → aberto; saída vazia → fechado', () => {
		expect(appPenNaLista('4821\n', 'darwin')).toBe(true)
		expect(appPenNaLista('4821\n5002\n', 'darwin')).toBe(true)
		expect(appPenNaLista('', 'darwin')).toBe(false)
		expect(appPenNaLista('\n', 'darwin')).toBe(false)
	})
	test('outras plataformas: sempre fechado', () => {
		expect(appPenNaLista(tasklistComPen, 'linux')).toBe(false)
		expect(appPenNaLista('4821\n', 'linux')).toBe(false)
	})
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
