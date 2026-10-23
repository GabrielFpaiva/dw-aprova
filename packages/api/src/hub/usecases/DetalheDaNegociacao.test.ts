import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { EtapaFinanceiro } from '@financeiro/enums'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { PreAnalise } from '@pre-analise/entities'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	empreendimento as empreendimentoTabela,
	negociacao as negociacaoTabela,
} from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarAnotacao,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarFinanceiro,
	criarNegociacao,
	criarProcesso,
	criarRetorno,
	criarSimulacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq, type SQL } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { DetalheDaNegociacao } from './DetalheDaNegociacao'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE },
}

/**
 * A06 (D06) e as abas Negociação e Financiamento do cliente na visão do Gerente (D05): a mesma leitura
 * do corretor na B08, de qualquer carteira, sem o telefone e sem nada que opere.
 */
describe('hub · A06 negociação na visão do Gerente', () => {
	let bed: TestBed
	let empreendimentoId: string
	let proximo = 0
	const ler = (id: string, ctx: typeof gerente | typeof corretor | typeof correspondente = gerente) =>
		bed.resolve<DetalheDaNegociacao>(DetalheDaNegociacao).execute({ id }, ctx)

	/** De outro corretor de propósito: o Gerente lê qualquer carteira. */
	const negociacao = async (corretorId = OUTRO_CORRETOR) => {
		const cliente = await criarCliente({ corretorId, nome: 'Ana Paula Santos', telefone: '83999994821' })
		const n = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await criarUnidade(empreendimentoId, { bloco: 'T2', numero: String(700 + proximo++) })).id,
			corretorId,
			correspondenteId: CORRESPONDENTE_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		return { cliente, negociacao: n }
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoId = (await criarEmpreendimento({ nome: 'Reserva do Vale' })).id
		proximo = 0
	})
	afterAll(() => bed.destroy())

	it('só o Gerente lê', async () => {
		const { negociacao: n } = await negociacao(CORRETOR_ID)
		for (const ctx of [corretor, correspondente])
			expect((await erroDe(ler(n.id, ctx))).code).toBe('NAO_AUTORIZADO')
	})

	it('negociação que não existe responde não encontrada', async () => {
		expect((await erroDe(ler(randomUUID()))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	it('traz a etapa crua e o bloco do financiamento, com a simulação vigente', async () => {
		const { negociacao: n } = await negociacao()
		const processo = await criarProcesso({
			negociacaoId: n.id,
			etapa: 'SIMULACAO',
			abertoPor: CORRESPONDENTE_ID,
		})
		const simulacao = await criarSimulacao({ processoId: processo.id, registradaPor: CORRESPONDENTE_ID })

		const lida = await ler(n.id)

		expect(lida.etapa).toBe('FINANCIAMENTO_EM_ANDAMENTO')
		expect(lida.financiamento).toMatchObject({
			processoId: processo.id,
			etapa: 'SIMULACAO',
			simulacao: { id: simulacao.id },
		})
		expect(lida.financiamento?.correspondente).not.toBeNull()
	})

	it('sem processo, o financiamento é null e diz o que falta para a documentação', async () => {
		const { negociacao: n } = await negociacao()

		const lida = await ler(n.id)

		expect(lida.financiamento).toBeNull()
		expect(lida.documentacaoQueFalta).toEqual(['RENDA', 'RG_CPF', 'COMPROVANTE_RESIDENCIA'])
	})

	it('traz a inconformidade e a pendência com o corretor, para o Gerente acompanhar', async () => {
		const { cliente, negociacao: n } = await negociacao()
		const processo = await criarProcesso({
			negociacaoId: n.id,
			etapa: 'INCONFORME',
			abertoPor: CORRESPONDENTE_ID,
		})
		await criarRetorno({
			processoId: processo.id,
			registradoPor: CORRESPONDENTE_ID,
			descricao: 'certidão vencida',
		})
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: n.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Comprovante ilegível.',
		})

		const lida = await ler(n.id)

		expect(lida.financiamento?.inconformidade?.texto).toBe('certidão vencida')
		expect(lida.pendencia?.texto).toBe('Comprovante de residência: Comprovante ilegível.')
	})

	it('o Gerente lê as anotações da linha do tempo, que ele não escreve (task 67)', async () => {
		const { negociacao: n } = await negociacao()
		await criarAnotacao({ negociacaoId: n.id, autorId: OUTRO_CORRETOR, texto: 'Cliente viaja até dia 10' })

		expect((await ler(n.id)).anotacoes).toMatchObject([
			{ texto: 'Cliente viaja até dia 10', autor: 'Outro Corretor', papel: 'CORRETOR' },
		])
	})

	/** O telefone completo é da carteira do corretor, para o WhatsApp; o Gerente não opera. */
	/**
	 * Task 65: a análise de crédito é do Gerente e do correspondente. A A06 a oferece só com o processo
	 * nos documentos recebidos e a negociação ativa; o resto segue só leitura.
	 */
	it('oferece a análise de crédito com os documentos recebidos, e mostra o resultado depois', async () => {
		const { negociacao: semProcesso } = await negociacao()
		expect((await ler(semProcesso.id)).acoes).toEqual([])

		const { negociacao: n } = await negociacao()
		await criarProcesso({ negociacaoId: n.id, abertoPor: CORRESPONDENTE_ID })
		expect((await ler(n.id)).acoes).toEqual(['REGISTRAR_ANALISE_DE_CREDITO', 'ANEXOS_DA_ANALISE'])
		expect((await ler(n.id)).financiamento?.credito).toBeNull()

		const { negociacao: aprovada } = await negociacao()
		await criarProcesso({
			negociacaoId: aprovada.id,
			etapa: 'ANALISE_CREDITO',
			creditoResultado: 'APROVADO_25',
			creditoEm: new Date(),
			creditoPor: ADMIN_ID,
			abertoPor: CORRESPONDENTE_ID,
		})
		const lida = await ler(aprovada.id)
		expect(lida.acoes).toEqual([])
		expect(lida.financiamento?.credito).toMatchObject({ resultado: 'APROVADO_25', condicao: null })
		expect(lida.jornada.find(p => p.passo === 'FINANCIAMENTO')?.detalhe).toContain('crédito aprovado')
	})

	it('negociação encerrada não oferece a análise de crédito', async () => {
		const { negociacao: n } = await negociacao()
		await criarProcesso({ negociacaoId: n.id, abertoPor: CORRESPONDENTE_ID })
		await db.update(negociacaoTabela).set({ etapa: 'CANCELADA' }).where(eq(negociacaoTabela.id, n.id))
		expect((await ler(n.id)).acoes).toEqual([])
	})

	/** Task 35: o aviso de desistência que o Gerente ainda não tratou, para o "Manter venda" da A06. */
	describe('o aviso de desistência pendente (task 35)', () => {
		const emContrato = async () => {
			const { negociacao: n } = await negociacao()
			await db
				.update(negociacaoTabela)
				.set({ etapa: 'CONTRATO_ASSINADO', contratoAssinadoEm: new Date(), vgv: '175000.00' })
				.where(eq(negociacaoTabela.id, n.id))
			return n
		}
		/** `avisoId`: o aviso que o "manter" tratou (review da #250). */
		const evento = (
			n: { id: string; clienteId: string },
			acao: string,
			em: Date,
			motivo: string,
			avisoId?: string,
		) =>
			criarEvento({
				acao,
				entidade: 'negociacao',
				entidadeId: n.id,
				clienteId: n.clienteId,
				autorTipo: 'USUARIO',
				autorId: acao === 'manter_venda' ? ADMIN_ID : OUTRO_CORRETOR,
				autorNome: acao === 'manter_venda' ? 'Gabriel Paiva' : 'Marina Souza',
				dados: { etapa: 'CONTRATO_ASSINADO', motivo, ...(avisoId ? { avisoId } : {}) },
				em,
			})

		it('sem aviso, nulo; com aviso, o motivo, quem avisou e quando', async () => {
			const n = await emContrato()
			expect((await ler(n.id)).avisoDeDesistencia).toBeNull()

			const em = new Date('2026-09-22T15:00:00.000Z')
			const aviso = await evento(n, 'avisar_desistencia', em, 'as parcelas não cabem')
			expect((await ler(n.id)).avisoDeDesistencia).toEqual({
				id: aviso.id,
				motivo: 'as parcelas não cabem',
				corretor: 'Marina Souza',
				avisadoEm: em,
			})
		})

		it('mantida a venda, nulo; um aviso novo volta', async () => {
			const n = await emContrato()
			const a = await evento(
				n,
				'avisar_desistencia',
				new Date('2026-09-22T15:00:00.000Z'),
				'as parcelas não cabem',
			)
			await evento(n, 'manter_venda', new Date('2026-09-23T15:00:00.000Z'), 'renegociamos a entrada', a.id)
			expect((await ler(n.id)).avisoDeDesistencia).toBeNull()

			await evento(n, 'avisar_desistencia', new Date('2026-09-24T15:00:00.000Z'), 'perdeu o emprego')
			expect((await ler(n.id)).avisoDeDesistencia?.motivo).toBe('perdeu o emprego')
		})
	})

	describe('a venda (task 70)', () => {
		it('antes do contrato não há venda, e o valor é o da unidade', async () => {
			const { negociacao: n } = await negociacao()
			const lida = await ler(n.id)
			expect(lida.venda).toBeNull()
			expect(lida.negociacao.valor).toBe('180000.00')
		})

		it('com o contrato, traz o VGV, a data e a comissão gravados, e o valor passa a ser o VGV', async () => {
			const { negociacao: n } = await negociacao()
			const assinadoEm = new Date('2026-09-22T15:00:00.000Z')
			await db
				.update(negociacaoTabela)
				.set({
					etapa: 'CONTRATO_ASSINADO',
					contratoAssinadoEm: assinadoEm,
					vgv: '175000.00',
					comissaoPercentual: '5.00',
					comissao: '8750.00',
				})
				.where(eq(negociacaoTabela.id, n.id))

			const lida = await ler(n.id)
			expect(lida.venda).toEqual({
				vgv: '175000.00',
				contratoAssinadoEm: assinadoEm,
				comissaoPercentual: '5.00',
				comissao: '8750.00',
			})
			// a unidade vale 180 mil hoje; a venda foi de 175 mil
			expect(lida.negociacao.valor).toBe('175000.00')
		})

		it('contrato sem percentual na G05: a venda vem sem comissão', async () => {
			const { negociacao: n } = await negociacao()
			await db
				.update(negociacaoTabela)
				.set({ etapa: 'CONTRATO_ASSINADO', contratoAssinadoEm: new Date(), vgv: '180000.00' })
				.where(eq(negociacaoTabela.id, n.id))

			expect((await ler(n.id)).venda).toMatchObject({ comissaoPercentual: null, comissao: null })
		})
	})

	/**
	 * Task 69: o painel "Financeiro" da A06 lê o registro do pós-conformidade, e o Gerente registra a
	 * próxima etapa quando ela anda — o encerrado e o da negociação cancelada não andam; o da entregue
	 * anda (o pagamento costuma vir depois).
	 */
	it('traz o financeiro depois da conformidade, e oferece o registro só quando ele anda', async () => {
		const { negociacao: n } = await negociacao()
		const p = await criarProcesso({
			negociacaoId: n.id,
			etapa: 'CONFORME',
			encerradoEm: new Date(),
			abertoPor: CORRESPONDENTE_ID,
		})
		expect((await ler(n.id)).financeiro).toBeNull()

		const f = await criarFinanceiro({ negociacaoId: n.id, processoId: p.id, etapa: 'NOTA_EMITIDA' })
		const lida = await ler(n.id)
		expect(lida.financeiro).toMatchObject({
			id: f.id,
			negociacaoId: n.id,
			processoId: p.id,
			etapa: 'NOTA_EMITIDA',
			prefeituraPagouEm: '2026-09-20',
			nota: { numero: 'NFS-e 457', emitidaEm: '2026-09-22', valor: '4500.00' },
			pagamento: null,
		})
		expect(lida.acoes).toEqual(['REGISTRAR_FINANCEIRO'])

		const encerrar = {
			etapa: 'IMOVEL_ENTREGUE' as const,
			encerradaEm: new Date(),
			acessoCorretorAte: new Date(),
		}
		await db.update(negociacaoTabela).set(encerrar).where(eq(negociacaoTabela.id, n.id))
		expect((await ler(n.id)).acoes).toEqual(['REGISTRAR_FINANCEIRO'])

		await db
			.update(negociacaoTabela)
			.set({ ...encerrar, etapa: 'CANCELADA', motivoEncerramento: 'Desistiu' })
			.where(eq(negociacaoTabela.id, n.id))
		expect((await ler(n.id)).acoes).toEqual([])
		expect((await ler(n.id)).financeiro?.etapa).toBe(EtapaFinanceiro.NOTA_EMITIDA)

		const { negociacao: outra } = await negociacao()
		const q = await criarProcesso({
			negociacaoId: outra.id,
			etapa: 'CONFORME',
			encerradoEm: new Date(),
			abertoPor: CORRESPONDENTE_ID,
		})
		await criarFinanceiro({ negociacaoId: outra.id, processoId: q.id, etapa: 'ENCERRADO' })
		expect((await ler(outra.id)).acoes).toEqual([])
	})

	it('não traz o telefone do cliente', async () => {
		const { negociacao: n } = await negociacao()

		expect(await ler(n.id)).not.toHaveProperty('telefone')
	})

	/** Review da 106.5: o cabeçalho só usa a jornada do cliente, então não paga a leitura da pré-análise órfã. */
	it('a A06 não lê a pré-análise nem a lista de correspondentes, mesmo com a órfã do cliente', async () => {
		const { cliente, negociacao: n } = await negociacao()
		await new DrizzlePreAnaliseRepository().save(
			PreAnalise.abrir({
				clienteId: cliente.id,
				correspondenteId: null,
				agora: new Date('2026-08-20T13:00:00Z'),
			}),
		)
		const dialeto = new PgDialect()
		const consultas: string[] = []
		const original = db.execute.bind(db)
		const espiao = spyOn(db, 'execute').mockImplementation(((consulta: Parameters<typeof db.execute>[0]) => {
			consultas.push(dialeto.sqlToQuery(consulta as SQL).sql)
			return original(consulta)
		}) as typeof db.execute)
		try {
			await ler(n.id)
		} finally {
			espiao.mockRestore()
		}

		expect(consultas.length).toBeGreaterThan(0)
		expect(consultas.filter(c => /from pre_analise\b/i.test(c))).toEqual([])
		expect(consultas.filter(c => /papel = 'CORRESPONDENTE'/.test(c) && /disponivel/.test(c))).toEqual([])
	})

	/** Task 93 (reunião de 08/10): a negociação sem unidade aparece pelo empreendimento e a preferência. */
	it('a negociação sem unidade mostra o empreendimento, a preferência e o valor do prédio', async () => {
		await db
			.update(empreendimentoTabela)
			.set({ valor: '250000.00' })
			.where(eq(empreendimentoTabela.id, empreendimentoId))
		const cliente = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'Ana Paula Santos' })
		const n = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: null,
			empreendimentoId,
			preferenciaAndar: 'ULTIMO',
			corretorId: OUTRO_CORRETOR,
			correspondenteId: CORRESPONDENTE_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})

		const lida = await ler(n.id)

		expect(lida.negociacao.unidade).toBe('Reserva do Vale · Último andar')
		expect(lida.negociacao.valor).toBe('250000.00')
		expect(lida.unidade).toMatchObject({
			empreendimentoId,
			empreendimento: 'Reserva do Vale',
			preferenciaAndar: 'ULTIMO',
			bloco: null,
			numero: null,
		})
	})
})
