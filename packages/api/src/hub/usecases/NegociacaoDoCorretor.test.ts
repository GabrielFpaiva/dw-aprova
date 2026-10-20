import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	cliente as clienteTabela,
	negociacao as negociacaoTabela,
	processoCaixa,
	retornoCaixa,
	usuario,
} from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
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
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { NegociacaoDoCorretor } from './NegociacaoDoCorretor'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('hub · B08 negociação do corretor', () => {
	let bed: TestBed
	let empreendimentoId: string
	let proximo = 0
	const ler = (id: string, ctx = corretor) =>
		bed.resolve<NegociacaoDoCorretor>(NegociacaoDoCorretor).execute({ id }, ctx)

	const unidade = () =>
		criarUnidade(empreendimentoId, {
			bloco: 'T2',
			numero: String(700 + proximo++),
			valor: '342000.00',
		})

	const negociacaoDele = async (nome = 'Ana Paula Santos') => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome })
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
		})
		return { cliente, negociacao }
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

	it('só o corretor lê', async () => {
		const { negociacao } = await negociacaoDele()
		for (const ctx of [
			gerente,
			{ usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
		]) {
			const { error } = await tryCatchAsync(() => ler(negociacao.id, ctx))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('negociação de outro corretor responde não encontrada', async () => {
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		const alheia = await criarNegociacao({
			clienteId: deOutro.id,
			unidadeId: (await unidade()).id,
			corretorId: OUTRO_CORRETOR,
		})

		const { error } = await tryCatchAsync(() => ler(alheia.id))

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	it('traz o cabeçalho, a jornada comercial e a unidade', async () => {
		const { negociacao } = await negociacaoDele()

		const lida = await ler(negociacao.id)

		expect(lida.negociacao.cliente).toBe('Ana Paula Santos')
		expect(lida.unidade.empreendimento).toBe('Reserva do Vale')
		expect(lida.jornada.length).toBeGreaterThan(0)
	})

	it('traz as anotações da linha do tempo, da mais antiga, com quem escreveu e o papel (task 67)', async () => {
		const { negociacao } = await negociacaoDele()
		const { negociacao: outra } = await negociacaoDele('Outro Cliente')
		await criarAnotacao({
			negociacaoId: negociacao.id,
			autorId: CORRESPONDENTE_ID,
			autorPapel: 'CORRESPONDENTE',
			texto: 'Banco pediu a certidão atualizada',
			em: new Date('2026-09-29T12:00:00Z'),
		})
		await criarAnotacao({
			negociacaoId: negociacao.id,
			autorId: CORRETOR_ID,
			texto: 'Cliente junta o 13º para a entrada',
			em: new Date('2026-09-28T12:00:00Z'),
		})
		await criarAnotacao({ negociacaoId: outra.id, autorId: CORRETOR_ID, texto: 'De outra negociação' })

		const { anotacoes } = await ler(negociacao.id)

		expect(anotacoes.map(a => [a.texto, a.autor, a.papel, a.em.toISOString()])).toEqual([
			['Cliente junta o 13º para a entrada', 'Corretor de Teste', 'CORRETOR', '2026-09-28T12:00:00.000Z'],
			[
				'Banco pediu a certidão atualizada',
				'Correspondente de Teste',
				'CORRESPONDENTE',
				'2026-09-29T12:00:00.000Z',
			],
		])
	})

	it('traz o financeiro da negociação depois da conformidade, só para ler (task 69)', async () => {
		const { negociacao } = await negociacaoDele()
		const processo = await criarProcesso({
			negociacaoId: negociacao.id,
			etapa: 'CONFORME',
			encerradoEm: new Date(),
			abertoPor: CORRESPONDENTE_ID,
		})
		expect((await ler(negociacao.id)).financeiro).toBeNull()

		await criarFinanceiro({
			negociacaoId: negociacao.id,
			processoId: processo.id,
			etapa: 'PAGAMENTO_EFETUADO',
		})
		const lida = await ler(negociacao.id)
		expect(lida.financeiro).toMatchObject({
			etapa: 'PAGAMENTO_EFETUADO',
			pagamento: { pagoEm: '2026-09-25', valor: '4500.00', forma: 'PIX' },
		})
		// o corretor lê: registrar é do Gerente e do financeiro
		expect(lida.acoes).not.toContain('REGISTRAR_FINANCEIRO' as never)
	})

	it('o bloco do financiamento sai do que o correspondente registrou', async () => {
		const { negociacao } = await negociacaoDele()
		const processo = await criarProcesso({
			negociacaoId: negociacao.id,
			etapa: 'EM_ANALISE',
			abertoPor: CORRESPONDENTE_ID,
		})
		await criarSimulacao({ processoId: processo.id, registradaPor: CORRESPONDENTE_ID })

		const { financiamento } = await ler(negociacao.id)

		expect(financiamento?.correspondente).not.toBeNull()
		expect(financiamento?.etapa).toBe('EM_ANALISE')
		expect(financiamento?.parcelaEstimada).toBe('1847.00')
		expect(financiamento?.entrada).toBe('42000.00')
	})

	/** Task 92 (reunião de 08/10): o corretor e o correspondente se falam pelo WhatsApp, à vista no painel. */
	it('o bloco do financiamento traz o WhatsApp do correspondente, ou nulo', async () => {
		const { negociacao } = await negociacaoDele()
		await criarProcesso({ negociacaoId: negociacao.id, etapa: 'EM_ANALISE', abertoPor: CORRESPONDENTE_ID })

		expect((await ler(negociacao.id)).financiamento?.correspondenteWhatsapp).toBeNull()

		await db.update(usuario).set({ whatsapp: '83977776666' }).where(eq(usuario.id, CORRESPONDENTE_ID))
		expect((await ler(negociacao.id)).financiamento?.correspondenteWhatsapp).toBe('83977776666')
	})

	describe('a simulação no bloco do financiamento (spec da simulação por PDF, §5)', () => {
		const emSimulacao = async () => {
			const { negociacao } = await negociacaoDele()
			const processo = await criarProcesso({
				negociacaoId: negociacao.id,
				etapa: 'SIMULACAO',
				abertoPor: CORRESPONDENTE_ID,
			})
			return { negociacao, processo }
		}
		it('traz a vigente e se ela tem o PDF; no empate de instante, a de maior id', async () => {
			const { negociacao, processo } = await emSimulacao()
			const em = new Date('2026-09-20T12:00:00Z')
			await criarSimulacao({
				id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
				processoId: processo.id,
				registradaPor: CORRESPONDENTE_ID,
				registradaEm: em,
				parcelaEstimada: '2000.00',
				dataSimulacao: '2026-09-18',
				pdfChave: `simulacao/${processo.id}/${crypto.randomUUID()}.pdf`,
				pdfTipo: 'application/pdf',
				pdfTamanhoBytes: 1000,
			})
			await criarSimulacao({
				id: '00000000-0000-4000-8000-000000000001',
				processoId: processo.id,
				registradaPor: CORRESPONDENTE_ID,
				registradaEm: em,
				parcelaEstimada: '1000.00',
			})
			const { financiamento } = await ler(negociacao.id)
			expect(financiamento?.simulacao).toEqual({
				id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
				registradaEm: em,
				dataSimulacao: '2026-09-18',
				temPdf: true,
			})
			expect(financiamento?.parcelaEstimada).toBe('2000.00')
		})
		it('a simulação de antes do PDF: temPdf falso', async () => {
			const { negociacao, processo } = await emSimulacao()
			await criarSimulacao({ processoId: processo.id, registradaPor: CORRESPONDENTE_ID })
			const { simulacao } = (await ler(negociacao.id)).financiamento ?? {}
			expect(simulacao?.temPdf).toBe(false)
			expect(simulacao?.dataSimulacao).toBeNull()
		})
		it('processo sem simulação: simulacao nula', async () => {
			const { negociacao } = await emSimulacao()
			expect((await ler(negociacao.id)).financiamento?.simulacao).toBeNull()
		})
	})

	/**
	 * Task 66 (decisão 8 de 29/09): o corretor simula na carteira dele. A B08 oferece "Cadastrar
	 * simulação" pela mesma regra que o `RegistrarSimulacao` cobra (`etapaAceitaSimulacao`): antes do
	 * aceite do cliente, com a negociação ativa. Depois do aceite, nem aguardando assinatura (task 87).
	 */
	describe('a ação "Cadastrar simulação" (task 66)', () => {
		it('com o crédito aprovado ou o processo em simulação', async () => {
			for (const etapa of ['ANALISE_CREDITO', 'SIMULACAO'] as const) {
				const { negociacao } = await negociacaoDele()
				await criarProcesso({ negociacaoId: negociacao.id, etapa, abertoPor: CORRESPONDENTE_ID })
				expect((await ler(negociacao.id)).acoes).toEqual(['CADASTRAR_SIMULACAO'])
			}
		})

		it('não depois do envio ao banco, nem sem processo', async () => {
			const { negociacao: semProcesso } = await negociacaoDele()
			expect((await ler(semProcesso.id)).acoes).toEqual([])
			// Task 87 (08/10): depois do aceite, não; a volta à simulação é o "Refazer" do correspondente.
			const { negociacao: aceita } = await negociacaoDele()
			await criarProcesso({
				negociacaoId: aceita.id,
				etapa: 'AGUARDANDO_ASSINATURA',
				abertoPor: CORRESPONDENTE_ID,
			})
			expect((await ler(aceita.id)).acoes).toEqual([])
			// Nos documentos recebidos, a simulação espera a análise de crédito (task 65).
			for (const etapa of [
				'DOCUMENTOS_RECEBIDOS',
				'DOCUMENTACAO_ENVIADA',
				'EM_ANALISE',
				'INCONFORME',
			] as const) {
				const { negociacao } = await negociacaoDele()
				await criarProcesso({ negociacaoId: negociacao.id, etapa, abertoPor: CORRESPONDENTE_ID })
				expect((await ler(negociacao.id)).acoes).toEqual([])
			}
			const { negociacao: conforme } = await negociacaoDele()
			await criarProcesso({
				negociacaoId: conforme.id,
				etapa: 'CONFORME',
				encerradoEm: new Date(),
				abertoPor: CORRESPONDENTE_ID,
			})
			expect((await ler(conforme.id)).acoes).toEqual([])
		})

		/**
		 * Task 65: o crédito não aprovado encerra o processo, mas segue no painel para o corretor ler o
		 * resultado e a condição; não oferece simulação.
		 */
		it('o crédito não aprovado fica no painel, com a condição, e sem simulação', async () => {
			const { negociacao } = await negociacaoDele()
			await criarProcesso({
				negociacaoId: negociacao.id,
				etapa: 'CREDITO_NAO_APROVADO',
				encerradoEm: new Date(),
				creditoResultado: 'CONDICIONADO',
				creditoCondicao: 'Entrada mínima de R$ 20 mil',
				creditoEm: new Date(),
				creditoPor: CORRESPONDENTE_ID,
				abertoPor: CORRESPONDENTE_ID,
			})
			const lida = await ler(negociacao.id)
			expect(lida.acoes).toEqual([])
			expect(lida.negociacao.situacao).toBe('CREDITO_NAO_APROVADO')
			expect(lida.financiamento).toMatchObject({
				etapa: 'CREDITO_NAO_APROVADO',
				credito: { resultado: 'CONDICIONADO', condicao: 'Entrada mínima de R$ 20 mil' },
			})
			expect(lida.financiamento?.credito?.por).toEqual(expect.any(String))
		})

		/**
		 * Review da #192: a situação (a régua da A05, `NEGOCIACOES`) desempata pelo id, como a etiqueta do
		 * crédito na carteira; os processos gravados em ordens opostas pegam o sem desempate. O painel do
		 * financiamento (`financiamento.etapa`) lê o mesmo processo (segundo review da #192): sem o desempate,
		 * o painel e a situação podiam contar processos diferentes.
		 */
		it('dois processos que contam no mesmo instante: a situação e o painel são os do de maior id', async () => {
			const criadoEm = new Date(Date.now() - 60_000)
			const lidos = async (processos: [string, 'CREDITO_NAO_APROVADO' | 'DOCUMENTOS_RECEBIDOS'][]) => {
				const { negociacao } = await negociacaoDele(`Cliente ${processos[0]?.[0]}`)
				for (const [id, etapa] of processos)
					await criarProcesso({
						id,
						negociacaoId: negociacao.id,
						etapa,
						criadoEm,
						encerradoEm: etapa === 'CREDITO_NAO_APROVADO' ? criadoEm : null,
						abertoPor: CORRESPONDENTE_ID,
					})
				const lida = await ler(negociacao.id)
				return { situacao: lida.negociacao.situacao, etapa: lida.financiamento?.etapa }
			}
			expect(
				await lidos([
					['ffffffff-ffff-4fff-bfff-fffffffffff1', 'CREDITO_NAO_APROVADO'],
					['00000000-0000-4000-8000-000000000001', 'DOCUMENTOS_RECEBIDOS'],
				]),
			).toEqual({ situacao: 'CREDITO_NAO_APROVADO', etapa: 'CREDITO_NAO_APROVADO' })
			expect(
				await lidos([
					['00000000-0000-4000-8000-000000000002', 'CREDITO_NAO_APROVADO'],
					['ffffffff-ffff-4fff-bfff-fffffffffff2', 'DOCUMENTOS_RECEBIDOS'],
				]),
			).toEqual({ situacao: 'DOCUMENTOS', etapa: 'DOCUMENTOS_RECEBIDOS' })
		})

		/**
		 * Review da #185: depois do não aprovado, a sinalização abre um processo novo na mesma negociação,
		 * e o painel e a situação passam a ser os dele — o encerrado sai da leitura.
		 */
		it('o processo novo depois do não aprovado toma o painel e a situação', async () => {
			const { negociacao } = await negociacaoDele()
			await criarProcesso({
				negociacaoId: negociacao.id,
				etapa: 'CREDITO_NAO_APROVADO',
				encerradoEm: new Date(),
				creditoResultado: 'RECUSADO',
				creditoEm: new Date(),
				creditoPor: CORRESPONDENTE_ID,
				abertoPor: CORRESPONDENTE_ID,
				criadoEm: new Date(Date.now() - 60_000),
			})
			const novo = await criarProcesso({ negociacaoId: negociacao.id, abertoPor: CORRESPONDENTE_ID })
			const lida = await ler(negociacao.id)
			expect(lida.financiamento).toMatchObject({
				processoId: novo.id,
				etapa: 'DOCUMENTOS_RECEBIDOS',
				credito: null,
			})
			expect(lida.negociacao.situacao).toBe('DOCUMENTOS')
		})

		/**
		 * Review da #185: o crédito aprovado espera a simulação, e a A05 o punha em "Financiamento". É a
		 * aba "Simulação" da A07, que junta as duas etapas que aceitam simulação.
		 */
		it('o crédito aprovado é a situação "Simulação"', async () => {
			const { negociacao } = await negociacaoDele()
			await criarProcesso({
				negociacaoId: negociacao.id,
				etapa: 'ANALISE_CREDITO',
				abertoPor: CORRESPONDENTE_ID,
			})
			expect((await ler(negociacao.id)).negociacao.situacao).toBe('SIMULACAO')
		})

		/** O `RegistrarSimulacao` recusa com `NEGOCIACAO_ENCERRADA`: a leitura não oferece o que vai falhar. */
		it('não com a negociação encerrada, mesmo que o processo tenha ficado para trás', async () => {
			const { negociacao } = await negociacaoDele()
			await criarProcesso({ negociacaoId: negociacao.id, etapa: 'SIMULACAO', abertoPor: CORRESPONDENTE_ID })
			await db
				.update(negociacaoTabela)
				.set({ etapa: 'IMOVEL_ENTREGUE' })
				.where(eq(negociacaoTabela.id, negociacao.id))
			expect((await ler(negociacao.id)).acoes).toEqual([])
		})
	})

	it('sem processo aberto, o bloco do financiamento é null', async () => {
		const { negociacao } = await negociacaoDele()

		const { financiamento } = await ler(negociacao.id)

		expect(financiamento).toBeNull()
	})

	it('traz a etapa crua da negociação e o telefone completo do cliente', async () => {
		const cliente = await criarCliente({
			corretorId: CORRETOR_ID,
			nome: 'Ana Paula Santos',
			telefone: '83999994821',
		})
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})

		const lida = await ler(negociacao.id)

		expect(lida.etapa).toBe('FINANCIAMENTO_EM_ANDAMENTO')
		expect(lida.telefone).toBe('83999994821')
	})

	/**
	 * É do processo em conformidade que o corretor registra o contrato, e ele segue no painel depois:
	 * o corretor continua vendo correspondente, parcela e o PDF da simulação (achado 7 do E2E do
	 * percurso; decisões da supertask de 29/09, item 4). Só a negociação cancelada o tira.
	 */
	it('o processo em conformidade segue no painel depois do contrato e da entrega; cancelada, some', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Santos' })
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		const processo = await criarProcesso({
			negociacaoId: negociacao.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'CONFORME',
			encerradoEm: new Date(),
		})

		expect((await ler(negociacao.id)).financiamento).toMatchObject({
			processoId: processo.id,
			etapa: 'CONFORME',
		})

		for (const etapa of ['CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE'] as const) {
			await db.update(negociacaoTabela).set({ etapa }).where(eq(negociacaoTabela.id, negociacao.id))
			expect((await ler(negociacao.id)).financiamento).toMatchObject({
				processoId: processo.id,
				etapa: 'CONFORME',
			})
		}

		await db
			.update(negociacaoTabela)
			.set({ etapa: 'CANCELADA' })
			.where(eq(negociacaoTabela.id, negociacao.id))
		expect((await ler(negociacao.id)).financiamento).toBeNull()
	})

	it('a inconformidade passada ao corretor aparece até ele marcar corrigido', async () => {
		const { negociacao } = await negociacaoDele()
		const processo = await criarProcesso({
			negociacaoId: negociacao.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'INCONFORME',
		})
		const retorno = await criarRetorno({
			processoId: processo.id,
			registradoPor: CORRESPONDENTE_ID,
			descricao: 'certidão vencida',
		})

		expect((await ler(negociacao.id)).financiamento?.inconformidade).toMatchObject({
			retornoId: retorno.id,
			texto: 'certidão vencida',
		})

		await db
			.update(retornoCaixa)
			.set({ resolvidoEm: new Date(), resolvidoPor: CORRETOR_ID })
			.where(eq(retornoCaixa.id, retorno.id))

		expect((await ler(negociacao.id)).financiamento?.inconformidade).toBeNull()
	})

	/**
	 * Revisão da varredura do correspondente: a conformidade passava por cima da correção aberta
	 * antes da recusa (CORRECAO_EM_ABERTO), e esses processos seguem CONFORME com a linha aberta. A
	 * B08 mostrava "Corrigido" no lugar de "Registrar contrato" (anexo B, item 35), como a fila do
	 * corretor já não mostra (`listarExigenciasAbertasDoCorretor`).
	 */
	it('correção aberta de processo já em conformidade não aparece: o próximo passo é o contrato', async () => {
		const { negociacao } = await negociacaoDele()
		const processo = await criarProcesso({
			negociacaoId: negociacao.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'CONFORME',
			encerradoEm: new Date(),
		})
		await criarRetorno({ processoId: processo.id, registradoPor: CORRESPONDENTE_ID })

		const { financiamento } = await ler(negociacao.id)
		expect(financiamento?.etapa).toBe('CONFORME')
		expect(financiamento?.inconformidade).toBeNull()
	})

	/** Teste em produção de 28/09: sem os documentos, o B08 leva a anexá-los em vez de só recusar. */
	it('diz o que falta para a documentação anexada, com a regra da sinalização', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await db.update(clienteTabela).set({ rendaTipo: 'INFORMAL' }).where(eq(clienteTabela.id, cliente.id))
		// o informal manda o extrato na primeira leva (task 105)
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual([
			'RG_CPF',
			'COMPROVANTE_RESIDENCIA',
			'EXTRATO_BANCARIO',
		])

		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'RG_CPF',
			situacao: 'AGUARDANDO_REVISAO',
		})
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'EXTRATO_BANCARIO',
			situacao: 'AGUARDANDO_REVISAO',
		})
		// Devolvido não ocupa a vaga do tipo.
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
		})
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual(['COMPROVANTE_RESIDENCIA'])

		// O do onboarding (sem negociação) conta, como na sinalização.
		await criarDocumento({ clienteId: cliente.id, tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'APROVADO' })
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual([])
	})

	/**
	 * Review da task 105: o envio ao banco espera a segunda leva e o estado civil, que são do corretor, e o
	 * próximo passo dizia "Com o correspondente". Na assinatura, a leitura passa a contá-los; antes, não.
	 */
	it('na assinatura, o que falta inclui o estado civil e a segunda leva; antes dela, não', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await db.update(clienteTabela).set({ rendaTipo: 'FORMAL' }).where(eq(clienteTabela.id, cliente.id))
		for (const tipo of ['RG_CPF', 'COMPROVANTE_RESIDENCIA', 'CONTRACHEQUE', 'CONTRACHEQUE'] as const)
			await criarDocumento({ clienteId: cliente.id, negociacaoId: negociacao.id, tipo, situacao: 'APROVADO' })
		const processo = await criarProcesso({
			negociacaoId: negociacao.id,
			etapa: 'SIMULACAO',
			abertoPor: CORRESPONDENTE_ID,
		})
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual([])

		await db
			.update(processoCaixa)
			.set({ etapa: 'AGUARDANDO_ASSINATURA' })
			.where(eq(processoCaixa.id, processo.id))
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual(['ESTADO_CIVIL', 'FGTS'])

		await db.update(clienteTabela).set({ estadoCivil: 'SOLTEIRO' }).where(eq(clienteTabela.id, cliente.id))
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual(['CERTIDAO_NASCIMENTO', 'FGTS'])
	})

	/**
	 * Review do Codex na #297: o card do B16 dizia "Anexar a segunda leva" pela etapa, e a renda trocada na assinatura
	 * abre vaga na primeira. A leitura diz se tudo o que falta é da segunda leva, pela leva de cada tipo.
	 */
	it('na assinatura, diz se tudo o que falta é da segunda leva', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await db
			.update(clienteTabela)
			.set({ rendaTipo: 'FORMAL', estadoCivil: 'SOLTEIRO' })
			.where(eq(clienteTabela.id, cliente.id))
		for (const tipo of ['RG_CPF', 'COMPROVANTE_RESIDENCIA', 'CONTRACHEQUE', 'CONTRACHEQUE'] as const)
			await criarDocumento({ clienteId: cliente.id, negociacaoId: negociacao.id, tipo, situacao: 'APROVADO' })
		await criarProcesso({
			negociacaoId: negociacao.id,
			etapa: 'AGUARDANDO_ASSINATURA',
			abertoPor: CORRESPONDENTE_ID,
		})
		expect(await ler(negociacao.id)).toMatchObject({
			documentacaoQueFalta: ['CERTIDAO_NASCIMENTO', 'FGTS'],
			faltaSoASegundaLeva: true,
		})

		await db
			.update(clienteTabela)
			.set({ rendaTipo: 'FORMAL_E_INFORMAL' })
			.where(eq(clienteTabela.id, cliente.id))
		expect(await ler(negociacao.id)).toMatchObject({
			documentacaoQueFalta: ['EXTRATO_BANCARIO', 'CERTIDAO_NASCIMENTO', 'FGTS'],
			faltaSoASegundaLeva: false,
		})

		await db.update(clienteTabela).set({ estadoCivil: null }).where(eq(clienteTabela.id, cliente.id))
		expect((await ler(negociacao.id)).faltaSoASegundaLeva).toBe(false)
	})

	/**
	 * A sinalização recusa sem renda (`RENDA_NAO_DECLARADA`), então o B08 não pode oferecê-la: a renda
	 * entra na lista, e o passo leva à B09, onde fica o "Declarar renda".
	 */
	it('sem renda declarada, a renda falta antes dos documentos', async () => {
		const { negociacao } = await negociacaoDele()
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual([
			'RENDA',
			'RG_CPF',
			'COMPROVANTE_RESIDENCIA',
		])
	})

	it('renda formal cobra os dois contracheques, e um só ainda falta', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await db.update(clienteTabela).set({ rendaTipo: 'FORMAL' }).where(eq(clienteTabela.id, cliente.id))
		for (const tipo of ['RG_CPF', 'COMPROVANTE_RESIDENCIA', 'CONTRACHEQUE'] as const)
			await criarDocumento({ clienteId: cliente.id, negociacaoId: negociacao.id, tipo, situacao: 'APROVADO' })
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual(['CONTRACHEQUE'])

		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'CONTRACHEQUE',
			situacao: 'AGUARDANDO_REVISAO',
		})
		expect((await ler(negociacao.id)).documentacaoQueFalta).toEqual([])
	})

	it('o financiamento traz o id do processo vivo', async () => {
		const { negociacao } = await negociacaoDele()
		const processo = await criarProcesso({ negociacaoId: negociacao.id, abertoPor: CORRESPONDENTE_ID })

		const { financiamento } = await ler(negociacao.id)

		expect(financiamento?.processoId).toBe(processo.id)
	})

	it('documento devolvido vira a pendência com o corretor', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Comprovante de residência ilegível.',
		})

		const { pendencia } = await ler(negociacao.id)

		// Anexo B, item 4: a pendência diz qual documento, não só o motivo.
		expect(pendencia?.texto).toBe('Comprovante de residência: Comprovante de residência ilegível.')
		expect(pendencia?.documentoId).not.toBeNull()
	})

	it('a correção reanexada fecha a pendência', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Comprovante de residência ilegível.',
			createdAt: diasAtras(2),
		})
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'AGUARDANDO_REVISAO',
			tentativa: 2,
		})

		const { pendencia } = await ler(negociacao.id)

		expect(pendencia).toBeNull()
	})

	it('o documento do onboarding devolvido também é pendência da negociação do cliente', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: null,
			origem: 'APP',
			tipo: 'RG_CPF',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Foto cortada.',
		})

		const { pendencia } = await ler(negociacao.id)

		expect(pendencia?.texto).toBe('Documento de identidade (RG, CPF ou carteira de motorista): Foto cortada.')
	})

	/** Fora da negociação ativa não há onde reanexar: o devolvido do onboarding não é pendência dela. */
	/**
	 * Review do Codex no #69: a correção do onboarding é da negociação ativa. A B08 de uma negociação
	 * antiga do mesmo cliente (outro corretor) não a mostra — o "Anexar documento" dali associaria o
	 * reenvio à negociação errada.
	 */
	it('a correção do onboarding aparece só na B08 da negociação ativa, não na da antiga', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Santos' })
		const antiga = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: OUTRO_CORRETOR,
			etapa: 'CANCELADA',
			encerradaEm: diasAtras(10),
			motivoEncerramento: 'cliente desistiu',
		})
		const ativa = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
		})
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: null,
			origem: 'APP',
			tipo: 'RG_CPF',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Foto cortada.',
		})
		const corretorAntigo = {
			usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR },
		}

		expect((await ler(ativa.id)).pendencia?.texto).toBe(
			'Documento de identidade (RG, CPF ou carteira de motorista): Foto cortada.',
		)
		expect((await ler(antiga.id, corretorAntigo)).pendencia).toBeNull()
	})

	it('com a negociação encerrada, o devolvido do onboarding não é pendência', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Santos' })
		const encerrada = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
			etapa: 'CANCELADA',
			encerradaEm: diasAtras(1),
			motivoEncerramento: 'cliente desistiu',
		})
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: null,
			origem: 'APP',
			tipo: 'RG_CPF',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Foto cortada.',
		})

		const { pendencia } = await ler(encerrada.id)

		expect(pendencia).toBeNull()
	})

	/**
	 * Task 44, item 1: depois de avisar a desistência a B08 não mudava, e um segundo clique mandava
	 * outra notificação ao Gerente. A leitura diz o último aviso, da trilha (decisão 7a: sem estado).
	 */
	describe('o aviso de desistência já mandado', () => {
		const aviso = (negociacaoId: string, autorId: string, autorNome: string, em: Date) =>
			criarEvento({
				acao: 'avisar_desistencia',
				autorTipo: 'USUARIO',
				autorId,
				autorNome,
				autorPapel: 'CORRETOR',
				entidade: 'negociacao',
				entidadeId: negociacaoId,
				dados: { etapa: 'CONTRATO_ASSINADO', motivo: 'A parcela apertou' },
				em,
			})

		it('sem aviso, nulo', async () => {
			const { negociacao } = await negociacaoDele()
			expect((await ler(negociacao.id)).desistenciaAvisada).toBeNull()
		})

		it('com dois avisos, o mais recente, com quem avisou', async () => {
			const { negociacao } = await negociacaoDele()
			await aviso(negociacao.id, OUTRO_CORRETOR, 'Outro Corretor', diasAtras(3))
			const recente = diasAtras(1)
			await aviso(negociacao.id, CORRETOR_ID, 'Corretor de Teste', recente)
			// o de outra negociação não conta
			const { negociacao: outra } = await negociacaoDele('Bruno Lima')
			await aviso(outra.id, CORRETOR_ID, 'Corretor de Teste', new Date())

			expect((await ler(negociacao.id)).desistenciaAvisada).toEqual({
				em: recente,
				por: 'Corretor de Teste',
				peloLeitor: true,
			})
		})

		it('o aviso de outro corretor, antes da troca de carteira, diz o nome dele', async () => {
			const { negociacao } = await negociacaoDele()
			await aviso(negociacao.id, OUTRO_CORRETOR, 'Outro Corretor', diasAtras(2))

			expect((await ler(negociacao.id)).desistenciaAvisada).toMatchObject({
				por: 'Outro Corretor',
				peloLeitor: false,
			})
		})
	})
})
