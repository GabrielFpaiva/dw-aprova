import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import type { MockClienteRepository } from '@cliente/repositories'
import { MockDocumentoRepository } from '@documento/repositories'
import { MockUnidadeRepository } from '@estoque/repositories'
import { MockFollowUpRepository } from '@followup/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { anexarPrimeiraLevaEm, comAsLevasAprovadas, PDF_MINIMO } from '@test/support/financiamento'
import { ZodError } from 'zod'
import { EtapaProcesso as E, ResultadoAnaliseCredito as R } from '../enums'
import { MockProcessoCaixaRepository } from '../repositories'
import {
	AbrirProcessoCaixa,
	BaixarPrintDaAnalise,
	IniciarPrintDaAnalise,
	RegistrarAnaliseDeCredito,
} from './index'

const id = () => crypto.randomUUID()
const correspondente = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const outroCorrespondente = { usuario: { id: id(), email: 'x@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: id(), email: 'g@dw.com', papel: Papel.GERENTE } }
/** Os primeiros bytes de um PNG: o mock guarda o que o navegador mandaria. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/**
 * Task 96 (reunião de 08/10): o print e a descrição da análise de crédito, em qualquer resultado e
 * opcionais. O print sobe em dois passos, como o formulário da task 03: a URL de envio e depois o
 * registro com a chave, que a API confere no storage. Quem acompanha o processo baixa, com evento.
 */
describe('financiamento · print e descrição da análise de crédito (task 96)', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		storage: MockDocumentoStorage,
		levas: [MockClienteRepository, MockDocumentoRepository],
		n: Negociacao

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		ns = new MockNegociacaoRepository()
		ps = new MockProcessoCaixaRepository(ns)
		storage = new MockDocumentoStorage()
		n = Negociacao.criar({
			clienteId: id(),
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: correspondente.usuario.id,
		})
		await ns.save(n)
		levas = await comAsLevasAprovadas(n)
	})

	const abrir = async () =>
		(
			await new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).execute(
				{ negociacaoId: n.id.value },
				correspondente,
			)
		).id
	const iniciar = (processoId: string, contentType = 'image/png', quem = correspondente) =>
		new IniciarPrintDaAnalise(ps, ns, storage, ...levas).execute(
			{ id: processoId, contentType, tamanhoBytes: PNG.byteLength } as never,
			quem,
		)
	/** Os dois passos do navegador: a URL, e o arquivo no storage. Devolve a chave. */
	const subir = async (processoId: string, contentType = 'image/png', bytes: Uint8Array = PNG) => {
		const { chave } = await iniciar(processoId, contentType)
		storage.enviados.set(chave, { bytes, contentType })
		return chave
	}
	const registrar = (processoId: string, corpo: Record<string, unknown>, quem = correspondente) =>
		new RegistrarAnaliseDeCredito(ps, ns, new MockFollowUpRepository(), storage, ...levas).execute(
			{ id: processoId, ...corpo } as never,
			quem,
		)
	const baixar = (processoId: string, quem: { usuario: typeof corretor.usuario } = corretor) =>
		new BaixarPrintDaAnalise(ps, ns, storage).execute({ id: processoId }, quem)

	describe('a URL de envio do print', () => {
		it('dá uma chave deste processo, com id nosso e a extensão do tipo, e deixa evento', async () => {
			const processoId = await abrir()
			const { chave, url } = await iniciar(processoId, 'image/jpeg')
			expect(chave).toMatch(new RegExp(`^analise/${processoId}/[0-9a-f-]{36}\\.jpg$`))
			expect(url).toContain(chave)
			expect(await eventosDe('iniciar_print_da_analise')).toHaveLength(1)
		})

		it('o Gerente também pede', async () => {
			const processoId = await abrir()
			expect((await iniciar(processoId, 'application/pdf', gerente)).chave).toEndWith('.pdf')
		})

		/**
		 * Review da task 105: a URL saía sem conferir as levas, o print subia, e a análise recusava com a
		 * primeira leva ainda em revisão. Cada tentativa deixava outra cópia no bucket, sem dono.
		 */
		it('com a primeira leva ainda em revisão, recusa antes de o arquivo subir, e não deixa evento', async () => {
			const [clientes] = levas
			const documentos = new MockDocumentoRepository()
			await anexarPrimeiraLevaEm(documentos, n.clienteId.value, n.id.value, { aprovada: false })
			levas = [clientes, documentos]
			const processoId = await abrir()

			expect((await erroDe(iniciar(processoId))).code).toBe('DOCUMENTOS_NAO_APROVADOS')
			expect(await eventosDe('iniciar_print_da_analise')).toHaveLength(0)
		})

		it('tipo fora da lista é recusado na entrada', async () => {
			const processoId = await abrir()
			expect(await erroDe(iniciar(processoId, 'text/html'))).toBeInstanceOf(ZodError)
		})

		it('o corretor não pede: 403', async () => {
			const processoId = await abrir()
			expect((await erroDe(iniciar(processoId, 'image/png', corretor)))?.code).toBe('NAO_AUTORIZADO')
		})

		it('depois da análise registrada não há mais envio', async () => {
			const processoId = await abrir()
			await registrar(processoId, { resultado: R.APROVADO_30 })
			expect((await erroDe(iniciar(processoId)))?.code).toBe('TRANSICAO_DE_PROCESSO_INVALIDA')
		})
	})

	describe('o registro com o print e a descrição', () => {
		for (const resultado of [R.APROVADO_30, R.RECUSADO])
			it(`${resultado} guarda os dois; o evento diz que há, sem o texto`, async () => {
				const processoId = await abrir()
				const chave = await subir(processoId)
				await registrar(processoId, {
					resultado,
					descricao: '  print do sistema do banco  ',
					print: { chave },
				})
				expect((await ps.findById(processoId))?.credito).toMatchObject({
					resultado,
					descricao: 'print do sistema do banco',
					print: { chave, contentType: 'image/png' },
				})
				const [evento] = await eventosDe('registrar_analise_de_credito')
				expect(evento?.dados).toMatchObject({ resultado, comDescricao: true, comPrint: true })
				expect(JSON.stringify(evento)).not.toContain('sistema do banco')
			})

		it('sem os dois continua como antes, e o evento diz que não há', async () => {
			const processoId = await abrir()
			await registrar(processoId, { resultado: R.APROVADO_25 })
			expect((await ps.findById(processoId))?.credito).toMatchObject({ descricao: null, print: null })
			const [evento] = await eventosDe('registrar_analise_de_credito')
			expect(evento?.dados).toMatchObject({ comDescricao: false, comPrint: false })
		})

		it('o print pedido e não enviado é recusado, e o processo não anda', async () => {
			const processoId = await abrir()
			const { chave } = await iniciar(processoId)
			expect(
				(await erroDe(registrar(processoId, { resultado: R.APROVADO_30, print: { chave } })))?.code,
			).toBe('PRINT_NAO_ENVIADO')
			expect((await ps.findById(processoId))?.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
		})

		it('o print de outro processo é recusado', async () => {
			const processoId = await abrir()
			const outro = `analise/${id()}/${id()}.png`
			storage.enviados.set(outro, { bytes: PNG, contentType: 'image/png' })
			expect(
				(await erroDe(registrar(processoId, { resultado: R.APROVADO_30, print: { chave: outro } })))?.code,
			).toBe('PRINT_INVALIDO')
			expect((await ps.findById(processoId))?.credito).toBeNull()
		})

		it('o arquivo que chegou com outro tipo é recusado', async () => {
			const processoId = await abrir()
			const chave = await subir(processoId, 'image/png')
			storage.enviados.set(chave, { bytes: PNG, contentType: 'text/html' })
			expect(
				(await erroDe(registrar(processoId, { resultado: R.APROVADO_30, print: { chave } })))?.code,
			).toBe('PRINT_INVALIDO')
		})

		it('o arquivo vazio é recusado', async () => {
			const processoId = await abrir()
			const chave = await subir(processoId, 'image/png', new Uint8Array())
			expect(
				(await erroDe(registrar(processoId, { resultado: R.APROVADO_30, print: { chave } })))?.code,
			).toBe('PRINT_INVALIDO')
		})

		/**
		 * Review da #220 (Codex): o tamanho declarado no passo 1 é só do navegador. O que subiu de verdade
		 * passa pelo limite da G05 no registro, e não só pelo teto global de 50 MB — como o assinado da #219.
		 */
		it('o print que subiu acima do limite da G05 não registra, mesmo declarado pequeno', async () => {
			const processoId = await abrir()
			const chave = await subir(processoId, 'image/png', new Uint8Array(11 * 1024 * 1024))
			expect(
				(await erroDe(registrar(processoId, { resultado: R.APROVADO_30, print: { chave } })))?.code,
			).toBe('ARQUIVO_ACIMA_DO_LIMITE')
			expect((await ps.findById(processoId))?.credito).toBeNull()
		})

		it('descrição acima do limite é recusada', async () => {
			const processoId = await abrir()
			expect(
				(await erroDe(registrar(processoId, { resultado: R.APROVADO_30, descricao: 'x'.repeat(1001) })))
					?.code,
			).toBe('ANALISE_DE_CREDITO_INVALIDA')
		})

		it('outro correspondente não alcança o processo, nem com o print dele', async () => {
			const processoId = await abrir()
			const chave = await subir(processoId)
			expect(
				(
					await erroDe(
						registrar(processoId, { resultado: R.APROVADO_30, print: { chave } }, outroCorrespondente),
					)
				)?.code,
			).toBe('PROCESSO_NAO_ENCONTRADO')
		})
	})

	describe('o download do print', () => {
		const comPrint = async (contentType = 'image/png') => {
			const processoId = await abrir()
			const chave = await subir(processoId, contentType, contentType === 'application/pdf' ? PDF_MINIMO : PNG)
			await registrar(processoId, { resultado: R.APROVADO_30, print: { chave } })
			return processoId
		}

		for (const [nome, quem] of [
			['o corretor', corretor],
			['o correspondente', correspondente],
			['o Gerente', gerente],
		] as const)
			it(`${nome} baixa o mesmo arquivo, com evento`, async () => {
				const processoId = await comPrint()
				const baixado = await baixar(processoId, quem)
				expect(baixado.bytes).toEqual(PNG)
				expect(baixado.contentType).toBe('image/png')
				expect(baixado.nomeArquivo).toMatch(/^print-da-analise-\d{4}-\d{2}-\d{2}\.png$/)
				const [evento] = await eventosDe('baixar_print_da_analise')
				expect(evento).toMatchObject({ entidade: 'print_da_analise', autorId: quem.usuario.id })
			})

		it('o PDF sai com a extensão dele', async () => {
			const processoId = await comPrint('application/pdf')
			expect((await baixar(processoId)).nomeArquivo).toEndWith('.pdf')
		})

		it('sem print, 404 e nenhum evento', async () => {
			const processoId = await abrir()
			await registrar(processoId, { resultado: R.APROVADO_30 })
			expect((await erroDe(baixar(processoId)))?.code).toBe('PRINT_INEXISTENTE')
			expect(await eventosDe('baixar_print_da_analise')).toHaveLength(0)
		})

		it('o arquivo que sumiu do storage é 404, sem evento', async () => {
			const processoId = await comPrint()
			storage.enviados.clear()
			expect((await erroDe(baixar(processoId)))?.code).toBe('PRINT_INEXISTENTE')
			expect(await eventosDe('baixar_print_da_analise')).toHaveLength(0)
		})

		it('quem não alcança o processo não fica sabendo do print', async () => {
			const processoId = await comPrint()
			expect((await erroDe(baixar(processoId, outroCorrespondente)))?.code).toBe('PROCESSO_NAO_ENCONTRADO')
		})
	})
})
