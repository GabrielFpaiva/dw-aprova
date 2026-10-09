import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { DocumentoStorage, FotoStorage, MockDocumentoStorage, MockFotoStorage } from '@shared/storage'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarEmpreendimento,
	criarHistoricoDeUnidade,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { EstoquePorEmpreendimento } from './EstoquePorEmpreendimento'
import { UnidadesDoEmpreendimento } from './UnidadesDoEmpreendimento'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')

describe('hub · A09/A10 estoque', () => {
	let bed: TestBed
	const storage = new MockDocumentoStorage()
	const fotos = new MockFotoStorage()
	const estoque = (ctx = gerente, input: object = {}) =>
		bed.resolve<EstoquePorEmpreendimento>(EstoquePorEmpreendimento).execute(input, ctx)
	const unidades = (input: object) =>
		bed.resolve<UnidadesDoEmpreendimento>(UnidadesDoEmpreendimento).execute(input, gerente)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
		bed.container.register(DocumentoStorage as unknown as InjectionToken<DocumentoStorage>, {
			useValue: storage,
		})
		bed.container.register(FotoStorage as unknown as InjectionToken<FotoStorage>, { useValue: fotos })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	async function semear() {
		const vale = await criarEmpreendimento({ nome: 'Reserva do Vale', publicado: true })
		const serra = await criarEmpreendimento({ nome: 'Alto da Serra', publicado: false })
		const u = (emp: string, numero: string, estado: string, extra: Record<string, unknown> = {}) =>
			criarUnidade(emp, { bloco: 'T3', numero, estado: estado as never, ...extra })
		await u(vale.id, '101', 'DISPONIVEL')
		await u(vale.id, '102', 'DISPONIVEL')
		await u(vale.id, '704', 'EM_NEGOCIACAO')
		await u(vale.id, '806', 'RESERVADA')
		const vendida = await u(vale.id, '902', 'VENDIDA')
		const bloqueada = await u(vale.id, '1201', 'BLOQUEADA', { motivoBloqueio: 'Laudo de vistoria pendente' })
		await u(serra.id, '201', 'DISPONIVEL')
		await criarHistoricoDeUnidade({
			unidadeId: vendida.id,
			usuarioId: ADMIN_ID,
			de: 'RESERVADA',
			para: 'VENDIDA',
			criadoEm: diasAtras(3, AGORA),
		})
		await criarHistoricoDeUnidade({
			unidadeId: bloqueada.id,
			usuarioId: ADMIN_ID,
			de: 'DISPONIVEL',
			para: 'BLOQUEADA',
			motivo: 'Laudo de vistoria pendente',
			criadoEm: diasAtras(6, AGORA),
		})
		return { vale, serra, bloqueada }
	}

	/**
	 * Regra mudada em 22/09, com a B10: o corretor **lê** o estoque — é a tela em que ele mostra
	 * o que há para vender. Ele continua sem poder mexer: bloquear e liberar unidade são do
	 * Gerente, e recusam o papel dele na porta daqueles usecases.
	 *
	 * O correspondente segue fora: o lado dele é a Caixa, não o estoque.
	 */
	it('corretor e Gerente leem o estoque; o correspondente não', async () => {
		expect(await estoque(corretor)).toBeDefined()
		expect(await estoque()).toBeDefined()
		expect(
			await erroDe(
				estoque({
					usuario: { id: randomUUID(), email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
				}),
			),
		).toMatchObject({ code: 'NAO_AUTORIZADO' })
	})

	/**
	 * Pré-lançamento (não publicado) não está à venda para o corretor: a B10 listava e deixava negociar
	 * (anexo B, item 24; decisões da supertask de 29/09, item 3). O Gerente segue vendo tudo.
	 */
	it('B10: o corretor lê só o publicado, nos cartões e nos números; as unidades do oculto são 404', async () => {
		const { serra } = await semear()

		const tela = await estoque(corretor)

		expect(tela.empreendimentos.map(e => e.nome)).toEqual(['Reserva do Vale'])
		expect(tela.indicadores).toMatchObject({ unidades: 6, disponiveis: 2 })
		expect(
			await erroDe(
				bed
					.resolve<UnidadesDoEmpreendimento>(UnidadesDoEmpreendimento)
					.execute({ empreendimentoId: serra.id }, corretor),
			),
		).toMatchObject({ code: 'EMPREENDIMENTO_NAO_ENCONTRADO' })
		expect((await unidades({ empreendimentoId: serra.id })).unidades).toHaveLength(1)
	})

	/** Task 93: sem unidade, o valor do prédio é o que o Gerente edita e o corretor vê na B10. */
	it('A09/B10: cada empreendimento traz o valor dele; sem valor informado, null', async () => {
		await criarEmpreendimento({ nome: 'Reserva do Vale', publicado: true, valor: '281000.00' })
		await criarEmpreendimento({ nome: 'Alto da Serra', publicado: true })

		const { empreendimentos } = await estoque(corretor)

		expect(empreendimentos.map(e => [e.nome, e.valor])).toEqual([
			['Alto da Serra', null],
			['Reserva do Vale', '281000.00'],
		])
	})

	it('A09: contagem por estado em cada empreendimento, e a situação de publicação', async () => {
		await semear()

		const { empreendimentos } = await estoque()

		expect(empreendimentos).toEqual([
			expect.objectContaining({ nome: 'Alto da Serra', unidades: 1, disponiveis: 1, publicado: false }),
			expect.objectContaining({
				nome: 'Reserva do Vale',
				unidades: 6,
				disponiveis: 2,
				emNegociacao: 1,
				reservadas: 1,
				vendidas: 1,
				bloqueadas: 1,
				publicado: true,
			}),
		])
	})

	/**
	 * A capa é a primeira imagem da galeria que existe no storage, já assinada: a galeria guarda
	 * chaves de um bucket privado. Chave que não é de galeria nunca é assinada, e arquivo que
	 * sumiu é pulado, como na leitura do app.
	 */
	it('A09/B10: a capa é a primeira imagem da galeria que existe, assinada; sem imagem, null', async () => {
		storage.enviados.clear()
		storage.enviados.set('galeria/capa.png', { bytes: new Uint8Array(), contentType: 'image/png' })
		storage.enviados.set('negociacao/123/rg.pdf', { bytes: new Uint8Array(), contentType: 'application/pdf' })
		await criarEmpreendimento({
			nome: 'Reserva do Vale',
			galeria: ['negociacao/123/rg.pdf', 'galeria/ausente.jpg', 'galeria/capa.png'],
		})
		await criarEmpreendimento({ nome: 'Alto da Serra', galeria: [] })

		const { empreendimentos } = await estoque(corretor)

		const capa = (nome: string) => empreendimentos.find(e => e.nome === nome)?.capa
		expect(capa('Reserva do Vale')).toContain('/galeria/capa.png')
		expect(capa('Alto da Serra')).toBeNull()
	})

	/** Task 74: a foto do bucket público é capa pela URL pública, sem assinar e sem ir ao storage. */
	it('A09/B10: capa do bucket público sai pela URL pública, antes da antiga assinada', async () => {
		storage.enviados.clear()
		storage.enviados.set('galeria/capa.png', { bytes: new Uint8Array(), contentType: 'image/png' })
		await criarEmpreendimento({ nome: 'Reserva do Vale', galeria: ['fotos/nova.png', 'galeria/capa.png'] })

		const { empreendimentos } = await estoque(corretor)

		expect(empreendimentos.find(e => e.nome === 'Reserva do Vale')?.capa).toBe(
			fotos.urlPublica('fotos/nova.png'),
		)
	})

	it('A09: indicadores e as unidades bloqueadas com motivo e desde quando', async () => {
		await semear()

		const tela = await estoque()

		expect(tela.indicadores).toEqual({
			unidades: 7,
			disponiveis: 3,
			emNegociacao: 1,
			reservadas: 1,
			vendidasNoMes: 1,
			vendidasNoTotal: 1,
		})
		expect(tela.bloqueadas).toEqual([
			expect.objectContaining({
				unidade: 'Reserva do Vale · T3 · 1201',
				motivo: 'Laudo de vistoria pendente',
				desdeEm: diasAtras(6, AGORA),
			}),
		])
	})

	it('A10: as unidades do empreendimento, a contagem por estado e a ação que cada uma admite', async () => {
		const { vale } = await semear()

		const tela = await unidades({ empreendimentoId: vale.id })

		expect(tela.empreendimento).toMatchObject({ nome: 'Reserva do Vale', publicado: true })
		expect(tela.contagem).toEqual({
			TODAS: 6,
			DISPONIVEL: 2,
			EM_NEGOCIACAO: 1,
			RESERVADA: 1,
			VENDIDA: 1,
			BLOQUEADA: 1,
		})
		const acao = Object.fromEntries(tela.unidades.map(u => [u.numero, u.acao]))
		// Anexo B, item 39: a entidade só bloqueia a partir de DISPONIVEL. Oferecer "Bloquear" à unidade
		// em negociação ou reservada levava o Gerente a um 409.
		expect(acao).toEqual({
			'101': 'BLOQUEAR',
			'102': 'BLOQUEAR',
			'704': null,
			'806': null,
			'902': null,
			'1201': 'LIBERAR',
		})
	})

	it('A10: filtra por estado; empreendimento que não existe é 404 com nome', async () => {
		const { vale } = await semear()

		expect(
			(await unidades({ empreendimentoId: vale.id, estado: 'DISPONIVEL' })).unidades.map(u => u.numero),
		).toEqual(['101', '102'])
		expect(await erroDe(unidades({ empreendimentoId: randomUUID() }))).toMatchObject({
			code: 'EMPREENDIMENTO_NAO_ENCONTRADO',
		})
	})

	/** Task 20: o seletor "Todas as situações" da A09 recorta a tabela de empreendimentos. */
	it('A09: a situação recorta os empreendimentos; indicadores e bloqueadas seguem o estoque inteiro', async () => {
		await semear()

		const inteiro = await estoque()
		const preLancamento = await estoque(gerente, { situacao: 'PRE_LANCAMENTO' })
		expect(preLancamento.empreendimentos.map(e => e.nome)).toEqual(['Alto da Serra'])
		expect(preLancamento.indicadores).toEqual(inteiro.indicadores)
		expect(preLancamento.bloqueadas).toEqual(inteiro.bloqueadas)
		expect((await estoque(gerente, { situacao: 'PUBLICADO' })).empreendimentos.map(e => e.nome)).toEqual([
			'Reserva do Vale',
		])
		// o corretor já lê só o publicado: pedir o pré-lançamento não o traz de volta
		expect((await estoque(corretor, { situacao: 'PRE_LANCAMENTO' })).empreendimentos).toEqual([])
		expect(await erroDe(estoque(gerente, { situacao: 'OCULTO' }))).toBeInstanceOf(ZodError)
	})
})
