import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { EstadoCivil } from '@cliente/enums'
import { PreferenciaAndar } from '@estoque/enums'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { EstadoInteresse } from '@interesse/enums'
import { PreAnalise } from '@pre-analise/entities'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	jornada as jornadaTable,
	lead as leadTable,
	negociacao,
	unidade,
} from '@shared/db/drizzle/schema'
import { MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarInteresse,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	criarVisita,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { DetalheDoCliente, interesseVivoUnico } from './DetalheDoCliente'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const em = (dia: string) => new Date(`2026-08-${dia}T10:00:00-03:00`)

/**
 * A porta da identidade de mentira, desligada por padrão: estes testes são do Hub de antes da frente 4 da task 29. O
 * caso da pré-aprovação liga a identidade e confere a trava do app.
 */
const PROVA_DE_VIDA = {
	mock: [{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider }],
	integration: [{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider }],
	real: [{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider }],
}

describe('hub · A04 cliente, jornada única', () => {
	let bed: TestBed
	const ler = (id: string) => bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id }, gerente)

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, PROVA_DE_VIDA],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bed.resolve<MockProvaDeVidaProvider>(ProvaDeVidaProvider).configurado = false
	})
	afterAll(() => bed.destroy())

	/** A Ana Paula do pen: cinco passos feitos, financiamento em andamento. */
	async function semearAna() {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const u = await criarUnidade(emp.id, {
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 3,
			metragem: '78.00',
			valor: '342000.00',
			estado: 'EM_NEGOCIACAO',
		})
		const ana = await criarCliente({
			nome: 'Ana Paula Santos',
			cpf: '12348212345',
			telefone: '83991234821',
			corretorId: CORRETOR_ID,
			createdAt: em('12'),
		})
		const i = await criarInteresse({
			clienteId: ana.id,
			unidadeId: u.id,
			estado: 'CONVERTIDO',
			createdAt: em('12'),
		})
		await criarEvento({
			acao: 'avancar_interesse',
			clienteId: ana.id,
			autorNome: 'Corretor de Teste',
			dados: { unidadeId: u.id, estado: 'CONTATO_REALIZADO' },
			em: em('12'),
		})
		await criarVisita({
			interesseId: i.id,
			clienteId: ana.id,
			unidadeId: u.id,
			inicioEm: em('16'),
			estado: 'REALIZADA',
			createdAt: em('15'),
		})
		await criarEvento({
			acao: 'avancar_interesse',
			clienteId: ana.id,
			dados: { unidadeId: u.id, estado: 'UNIDADE_ESCOLHIDA' },
			em: em('18'),
		})
		const n = await criarNegociacao({
			clienteId: ana.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
			interesseId: i.id,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			createdAt: em('18'),
		})
		await criarProcesso({
			negociacaoId: n.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'EM_ANALISE',
			criadoEm: em('23'),
		})
		await criarEvento({
			acao: 'avancar_etapa',
			clienteId: ana.id,
			dados: { de: 'INICIADA', para: 'FINANCIAMENTO_EM_ANDAMENTO' },
			em: em('23'),
		})
		return ana
	}

	/** Review do Codex na #97: a negociação aberta direto pula contato e visita, e eles não viram "feito". */
	it('negociação aberta direto do cliente: contato e visita pulados ficam em aberto', async () => {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const u = await criarUnidade(emp.id, { bloco: 'T2', numero: '705', estado: 'EM_NEGOCIACAO' })
		const bia = await criarCliente({ nome: 'Bia Souza', corretorId: CORRETOR_ID, createdAt: em('12') })
		const i = await criarInteresse({
			clienteId: bia.id,
			unidadeId: u.id,
			estado: 'CONVERTIDO',
			createdAt: em('12'),
		})
		await criarEvento({
			acao: 'abrir_negociacao_direta',
			clienteId: bia.id,
			dados: { unidadeId: u.id, estado: 'UNIDADE_ESCOLHIDA' },
			em: em('12'),
		})
		await criarNegociacao({
			clienteId: bia.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			interesseId: i.id,
			createdAt: em('12'),
		})

		const { jornada } = await ler(bia.id)

		expect(jornada.map(p => [p.passo, p.estado])).toEqual([
			['INTERESSE_RECEBIDO', 'feito'],
			['CONTATO_REALIZADO', 'futuro'],
			['VISITA_AGENDADA', 'futuro'],
			['UNIDADE_ESCOLHIDA', 'feito'],
			['NEGOCIACAO_INICIADA', 'atual'],
			['FINANCIAMENTO', 'futuro'],
			['CONTRATO_ASSINADO', 'futuro'],
			['IMOVEL_ENTREGUE', 'futuro'],
		])
	})

	it('traz a negociação que conta, para a B16 mostrar e tirar dela o próximo passo', async () => {
		const ana = await semearAna()
		const [negociacaoDaAna] = await db.select().from(negociacao).where(eq(negociacao.clienteId, ana.id))
		expect((await ler(ana.id)).negociacaoId).toBe(negociacaoDaAna?.id ?? 'sem negociação semeada')

		const semNada = await criarCliente({ nome: 'Sem Nada', corretorId: CORRETOR_ID })
		expect((await ler(semNada.id)).negociacaoId).toBeNull()
	})

	/** Review do Codex na #109: a B08 autoriza pelo corretor da negociação e daria 404 ao novo. */
	it('negociação que ficou com o corretor antigo, depois da troca de carteira, não conta para o novo', async () => {
		const ana = await semearAna()
		await db.update(negociacao).set({ corretorId: OUTRO_CORRETOR }).where(eq(negociacao.clienteId, ana.id))
		const novo = bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, corretor)

		expect((await novo).negociacaoId).toBeNull()
	})

	/** O Gerente lê a negociação pela A06, que não recorta por carteira: as abas dele mostram qualquer uma. */
	it('para o Gerente, a negociação que ficou com o corretor antigo conta', async () => {
		const ana = await semearAna()
		const [daAna] = await db.select().from(negociacao).where(eq(negociacao.clienteId, ana.id))
		await db.update(negociacao).set({ corretorId: OUTRO_CORRETOR }).where(eq(negociacao.clienteId, ana.id))

		expect((await ler(ana.id)).negociacaoId).toBe(daAna?.id ?? 'sem negociação semeada')
	})

	/**
	 * Task 44, item 4: sem negociação ativa, as abas Negociação e Financiamento diziam "ainda não tem
	 * negociação aberta" a quem teve uma, cancelada, e ela está na trilha e na B08/A06.
	 */
	describe('a negociação cancelada, sem uma ativa', () => {
		const cancelarADaAna = async (clienteId: string) => {
			const canceladaEm = em('20')
			await db
				.update(negociacao)
				.set({
					etapa: 'CANCELADA',
					encerradaEm: canceladaEm,
					acessoCorretorAte: em('27'),
					motivoEncerramento: 'cliente desistiu',
				})
				.where(eq(negociacao.clienteId, clienteId))
			const [daAna] = await db.select().from(negociacao).where(eq(negociacao.clienteId, clienteId))
			return { id: daAna?.id ?? 'sem negociação semeada', canceladaEm }
		}

		it('traz a mais recente, com a unidade e a data', async () => {
			const ana = await semearAna()
			const cancelada = await cancelarADaAna(ana.id)

			const lida = await ler(ana.id)
			expect(lida.negociacaoId).toBeNull()
			expect(lida.negociacaoCancelada).toEqual({
				id: cancelada.id,
				unidade: 'Reserva do Vale · T2 · 704',
				canceladaEm: cancelada.canceladaEm,
			})
		})

		it('com uma ativa depois da cancelada, nula', async () => {
			const ana = await semearAna()
			await cancelarADaAna(ana.id)
			const emp = await criarEmpreendimento({ nome: 'Alto da Serra' })
			const outra = await criarUnidade(emp.id, { bloco: 'A', numero: '101', valor: '280000.00' })
			await criarNegociacao({ clienteId: ana.id, unidadeId: outra.id, corretorId: CORRETOR_ID })

			const lida = await ler(ana.id)
			expect(lida.negociacaoId).not.toBeNull()
			expect(lida.negociacaoCancelada).toBeNull()
		})

		it('quem nunca teve negociação, nula', async () => {
			const semNada = await criarCliente({ nome: 'Sem Nada', corretorId: CORRETOR_ID })
			expect((await ler(semNada.id)).negociacaoCancelada).toBeNull()
		})

		/** A B08 autoriza pelo corretor da negociação: o link só vai a quem a abre, como o `negociacaoId`. */
		it('a do corretor antigo, depois da troca de carteira: o texto vale, o link não', async () => {
			const ana = await semearAna()
			await cancelarADaAna(ana.id)
			await db.update(negociacao).set({ corretorId: OUTRO_CORRETOR }).where(eq(negociacao.clienteId, ana.id))

			const doNovo = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, corretor)
			expect(doNovo.negociacaoCancelada).toMatchObject({ id: null, unidade: 'Reserva do Vale · T2 · 704' })
			expect((await ler(ana.id)).negociacaoCancelada?.id).not.toBeNull()
		})

		/**
		 * Review da task 44: a troca de carteira deixa a entregue com o corretor antigo (`ETAPAS_ENCERRADAS`).
		 * Para o novo, nem a que conta (não abre a B08 dela) nem a cancelada (ela existe): a aba dizia "ainda
		 * não tem negociação" a um cliente com o imóvel entregue.
		 */
		it('a entregue que ficou com o corretor antigo: o novo sabe qual, sem o link', async () => {
			const ana = await semearAna()
			await db
				.update(negociacao)
				.set({
					corretorId: OUTRO_CORRETOR,
					etapa: 'IMOVEL_ENTREGUE',
					contratoAssinadoEm: em('22'),
					vgv: '342000.00',
					encerradaEm: em('25'),
					acessoCorretorAte: em('30'),
				})
				.where(eq(negociacao.clienteId, ana.id))

			const doNovo = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, corretor)
			expect(doNovo.negociacaoId).toBeNull()
			expect(doNovo.negociacaoCancelada).toBeNull()
			expect(doNovo.negociacaoDeOutroCorretor).toEqual({ unidade: 'Reserva do Vale · T2 · 704' })
			// o Gerente a abre pela A06: para ele, ela conta
			expect((await ler(ana.id)).negociacaoDeOutroCorretor).toBeNull()
		})
	})

	it('cabeçalho com CPF e telefone mascarados, cliente desde e a etapa comercial', async () => {
		const ana = await semearAna()

		const tela = await ler(ana.id)

		expect(tela.cliente).toMatchObject({
			nome: 'Ana Paula Santos',
			cpf: '•••.482.•••-••',
			telefone: '(83) 9••••-4821',
			etapa: 'FINANCIAMENTO',
		})
		expect(tela.cliente.desdeEm).toEqual(em('12'))
	})

	/** Task 41: o cabeçalho da B16 dizia "Contrato assinado" com o card dizendo "Imóvel entregue". */
	it('a etapa comercial do cliente com o imóvel entregue é a entrega, não o contrato', async () => {
		const ana = await semearAna()
		await db.update(negociacao).set({ etapa: 'IMOVEL_ENTREGUE' }).where(eq(negociacao.clienteId, ana.id))

		expect((await ler(ana.id)).cliente.etapa).toBe('IMOVEL_ENTREGUE')
	})

	it('a jornada: o que já aconteceu tem data; o último passo alcançado é o atual; o resto é futuro', async () => {
		const ana = await semearAna()

		const { jornada } = await ler(ana.id)

		expect(jornada.map(p => [p.passo, p.estado])).toEqual([
			['INTERESSE_RECEBIDO', 'feito'],
			['CONTATO_REALIZADO', 'feito'],
			['VISITA_AGENDADA', 'feito'],
			['UNIDADE_ESCOLHIDA', 'feito'],
			['NEGOCIACAO_INICIADA', 'feito'],
			['FINANCIAMENTO', 'atual'],
			['CONTRATO_ASSINADO', 'futuro'],
			['IMOVEL_ENTREGUE', 'futuro'],
		])
		expect(jornada[0]).toMatchObject({ em: em('12'), detalhe: 'Reserva do Vale · T2 · 704' })
		expect(jornada[1]).toMatchObject({ detalhe: 'Corretor de Teste' })
		expect(jornada[2]).toMatchObject({ em: em('15'), detalhe: 'visita realizada em 16/08' })
		expect(jornada[5]).toMatchObject({
			em: em('23'),
			detalhe: 'em análise · Correspondente de Teste',
		})
		expect(jornada[6]).toMatchObject({ em: null, detalhe: null })
	})

	it('quem cuida, a unidade da negociação e as contagens das abas', async () => {
		const ana = await semearAna()

		const tela = await ler(ana.id)

		expect(tela.responsaveis).toEqual([
			{ papel: 'CORRETOR', nome: 'Corretor de Teste' },
			{ papel: 'CORRESPONDENTE', nome: 'Correspondente de Teste' },
		])
		expect(tela.unidade).toMatchObject({
			empreendimento: 'Reserva do Vale',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			quartos: 3,
			metragem: '78.00',
			valor: '342000.00',
			estado: 'EM_NEGOCIACAO',
		})
		expect(tela.contagem).toMatchObject({ interesses: 1, visitas: 1, documentos: 0 })
		expect(tela.contagem.historico).toBe(3)
	})

	/** Review da #188: com o contrato assinado, o cartão da unidade mostra o VGV congelado, e não o preço de hoje. */
	it('o valor da unidade é o da venda depois do contrato', async () => {
		const ana = await semearAna()
		await db
			.update(negociacao)
			.set({ etapa: 'CONTRATO_ASSINADO', contratoAssinadoEm: em('25'), vgv: '342000.00' })
			.where(eq(negociacao.clienteId, ana.id))
		await db.update(unidade).set({ valor: '360000.00', estado: 'RESERVADA' })

		expect((await ler(ana.id)).unidade).toMatchObject({ valor: '342000.00', estado: 'RESERVADA' })
	})

	it('a contagem de documentos é a da aba: os vivos e a devolução sem reenvio que a B09 põe na vaga', async () => {
		// renda informal também: a segunda leva tem a vaga do extrato bancário
		const ana = await criarCliente({
			nome: 'Ana Paula Santos',
			corretorId: CORRETOR_ID,
			rendaTipo: 'FORMAL_E_INFORMAL',
		})
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const t2 = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
		const doT2 = await criarInteresse({ clienteId: ana.id, unidadeId: t2.id, estado: 'CONVERTIDO' })
		const n = await criarNegociacao({
			clienteId: ana.id,
			unidadeId: t2.id,
			corretorId: CORRETOR_ID,
			interesseId: doT2.id,
		})
		const dia = (d: string) => new Date(`2026-08-${d}T10:00:00-03:00`)
		await criarDocumento({ clienteId: ana.id, tipo: 'RG_CPF', situacao: 'APROVADO' })
		// devolvido e já reenviado: a aba mostra o reenvio, não os dois
		await criarDocumento({
			clienteId: ana.id,
			negociacaoId: n.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			createdAt: dia('10'),
			revisadoEm: dia('11'),
		})
		await criarDocumento({
			clienteId: ana.id,
			negociacaoId: n.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'AGUARDANDO_REVISAO',
			createdAt: dia('12'),
		})
		// devolvido e ainda sem reenvio: a B09 o põe na vaga, como "Corrigir"
		await criarDocumento({
			clienteId: ana.id,
			negociacaoId: n.id,
			tipo: 'EXTRATO_BANCARIO',
			situacao: 'DEVOLVIDO',
			createdAt: dia('10'),
			revisadoEm: dia('11'),
		})
		await criarDocumento({ clienteId: ana.id, tipo: 'CERTIDAO_NASCIMENTO', situacao: 'ABANDONADO' })

		expect((await ler(ana.id)).contagem.documentos).toBe(3)
	})

	it('cliente que não existe é 404 com nome, não tela vazia', async () => {
		expect(await erroDe(ler(randomUUID()))).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
	})

	/** Hub sem admin: o corretor opera o cliente dele, e o detalhe é a tela onde faz isso (B16). */
	describe('o corretor', () => {
		const lerComo = (id: string, quem: typeof corretor) =>
			bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id }, quem)

		it('lê o cliente da carteira dele', async () => {
			const c = await criarCliente({ nome: 'Ana Paula Santos', corretorId: CORRETOR_ID })
			expect((await lerComo(c.id, corretor)).cliente.nome).toBe('Ana Paula Santos')
		})

		/** Anexo B, item 22: a B16 oferecia "Abrir negociação" e a API recusava com CREDITO_NAO_LIBERADO. */
		/** Task 58: a jornada parada em `CPF_INFORMADO` não espera mais consulta; a bloqueada, sim. */
		it('diz se a jornada foi bloqueada pelo bureau; parada em CPF_INFORMADO não trava', async () => {
			const semJornada = await criarCliente({ nome: 'Sem jornada', corretorId: CORRETOR_ID })
			expect((await lerComo(semJornada.id, corretor)).cliente.creditoPendente).toBe(false)

			for (const [estado, pendente] of [
				['CPF_INFORMADO', false],
				['BLOQUEADO_CORRETOR', true],
				['PODE_CONTINUAR', false],
			] as const) {
				const c = await criarCliente({ nome: estado, corretorId: CORRETOR_ID })
				await db.insert(jornadaTable).values({ id: randomUUID(), clienteId: c.id, estado })
				expect((await lerComo(c.id, corretor)).cliente.creditoPendente).toBe(pendente)
			}
		})

		/**
		 * Task 60: o lead é a porta de entrada de todo cliente, e o `exigirCreditoLiberado` não o olha mais
		 * (da task 18 à 60 o lead vivo esperava a liberação). A B16 diz o mesmo que a API.
		 */
		it('lead, vivo ou não, sem jornada bloqueada, não é crédito pendente', async () => {
			for (const [estado, pendente] of [
				['NOVO', false],
				['SEM_POSSIBILIDADE', false],
				['RECUPERADO', false],
			] as const) {
				const c = await criarCliente({ nome: `Lead ${estado}`, corretorId: CORRETOR_ID, origem: 'HUB' })
				await db.insert(leadTable).values({
					id: randomUUID(),
					clienteId: c.id,
					estado,
					...(estado === 'RECUPERADO'
						? { motivoLiberacao: 'ok', liberadoPor: CORRETOR_ID, liberadoEm: new Date() }
						: {}),
				})
				expect((await lerComo(c.id, corretor)).cliente.creditoPendente).toBe(pendente)
			}
		})

		/**
		 * Task 29, frente 4 (decisão 4, plano P5): com a identidade ligada, o cliente do app que não passou da
		 * pré-aprovação não negocia, e a B16 diz o mesmo que a API. O do Hub e o já aprovado, não.
		 */
		it('a pré-aprovação do app pendente é crédito pendente, só com a identidade ligada', async () => {
			const provaDeVida = bed.resolve<MockProvaDeVidaProvider>(ProvaDeVidaProvider)
			const casos = [
				['APP', 'EM_ANALISE', true],
				['APP', 'PODE_CONTINUAR', true],
				['APP', 'CONTA_LIBERADA', false],
				['APP', 'CONTA_CRIADA', false],
				['HUB', 'PODE_CONTINUAR', false],
			] as const
			const ids: string[] = []
			for (const [origem, estado] of casos) {
				const c = await criarCliente({ nome: `${origem} ${estado}`, corretorId: CORRETOR_ID, origem })
				await db.insert(jornadaTable).values({ id: randomUUID(), clienteId: c.id, estado })
				ids.push(c.id)
			}
			provaDeVida.configurado = true
			for (const [i, [origem, estado, pendente]] of casos.entries()) {
				const { cliente } = await lerComo(ids[i] as string, corretor)
				expect({ origem, estado, ...cliente }).toMatchObject({
					origem,
					estado,
					creditoPendente: pendente,
					preAprovacaoPendente: pendente,
				})
			}
			provaDeVida.configurado = false
			const { cliente } = await lerComo(ids[0] as string, corretor)
			expect([cliente.creditoPendente, cliente.preAprovacaoPendente]).toEqual([false, false])
		})

		/** Igual ao `ObterCliente`: distinguir "não existe" de "é de outro" contaria que o CPF é cliente. */
		it('cliente de outra carteira responde como se não existisse', async () => {
			const c = await criarCliente({ nome: 'Ana Paula Santos', corretorId: CORRETOR_ID })
			expect(await erroDe(lerComo(c.id, outroCorretor))).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
		})

		it('cliente sem corretor não é de ninguém da equipe de vendas', async () => {
			const c = await criarCliente({ nome: 'Ana Paula Santos' })
			expect(await erroDe(lerComo(c.id, corretor))).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
		})
	})

	/** Task 57: o estado civil declarado vai para os dados do cabeçalho; nulo para quem não declarou. */
	it('devolve o estado civil declarado, e nulo sem declaração', async () => {
		const casada = await criarCliente({ nome: 'Ana', estadoCivil: 'CASADO', corretorId: CORRETOR_ID })
		const semDeclarar = await criarCliente({ nome: 'Bia', corretorId: CORRETOR_ID })
		expect((await ler(casada.id)).cliente.estadoCivil).toBe(EstadoCivil.CASADO)
		expect((await ler(semDeclarar.id)).cliente.estadoCivil).toBeNull()
	})

	/** Task 84: a resposta do primeiro imóvel vai para os dados do cabeçalho; nulo para quem não respondeu. */
	it('devolve a resposta do primeiro imóvel, e nulo sem resposta', async () => {
		const primeiro = await criarCliente({ nome: 'Ana', primeiroImovel: true, corretorId: CORRETOR_ID })
		const naoEPrimeiro = await criarCliente({ nome: 'Bia', primeiroImovel: false, corretorId: CORRETOR_ID })
		const semResposta = await criarCliente({ nome: 'Caio', corretorId: CORRETOR_ID })
		expect((await ler(primeiro.id)).cliente.primeiroImovel).toBe(true)
		expect((await ler(naoEPrimeiro.id)).cliente.primeiroImovel).toBe(false)
		expect((await ler(semResposta.id)).cliente.primeiroImovel).toBeNull()
	})

	/** O WhatsApp do cabeçalho da B16: o número completo só para o corretor da carteira. */
	/**
	 * Task 92 (reunião de 08/10): o WhatsApp do cliente à vista em toda tela, também na do Gerente. Antes
	 * (decisão 11) ele só via; agora fala com o cliente direto.
	 */
	it('temEmail diz se há e-mail, sem nunca devolver o e-mail', async () => {
		const sem = await criarCliente({ nome: 'Sem Email', corretorId: CORRETOR_ID })
		await db.update(cliente).set({ email: null }).where(eq(cliente.id, sem.id))
		const com = await criarCliente({ nome: 'Com Email', corretorId: CORRETOR_ID })
		await db.update(cliente).set({ email: 'segredo@dw.com' }).where(eq(cliente.id, com.id))
		const a = await ler(sem.id)
		const b = await ler(com.id)
		expect(a.cliente.temEmail).toBe(false)
		expect(b.cliente.temEmail).toBe(true)
		expect(JSON.stringify(b)).not.toContain('segredo@dw.com')
	})

	it('o corretor da carteira e o Gerente recebem o telefone completo para o WhatsApp', async () => {
		const ana = await criarCliente({ nome: 'Ana', telefone: '83991234821', corretorId: CORRETOR_ID })
		const doCorretor = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, corretor)
		expect(doCorretor.cliente.telefoneParaContato).toBe('83991234821')
		expect(doCorretor.cliente.telefone).not.toBe('83991234821')

		expect((await ler(ana.id)).cliente.telefoneParaContato).toBe('83991234821')
	})

	describe('interesseVivoUnico (task 106.4)', () => {
		const vivoDe = async (id: string, quem: typeof gerente | typeof corretor = gerente) =>
			(await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id }, quem)).interesseVivoUnico

		it('zero interesses: nulo', async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			expect(await vivoDe(c.id)).toBeNull()
		})

		it('um vivo: id, empreendimento e preferência de andar', async () => {
			const emp = await criarEmpreendimento()
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			const i = await criarInteresse({
				clienteId: c.id,
				unidadeId: null,
				empreendimentoId: emp.id,
				preferenciaAndar: 'ULTIMO',
				corretorId: CORRETOR_ID,
			})
			expect(await vivoDe(c.id)).toEqual({
				id: i.id,
				empreendimentoId: emp.id,
				preferenciaAndar: PreferenciaAndar.ULTIMO,
			})
		})

		it('um vivo sem preferência de andar (interesse de antes, com unidade): preferência nula', async () => {
			const emp = await criarEmpreendimento()
			const u = await criarUnidade(emp.id)
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			const i = await criarInteresse({ clienteId: c.id, unidadeId: u.id, corretorId: CORRETOR_ID })
			expect(await vivoDe(c.id)).toEqual({ id: i.id, empreendimentoId: emp.id, preferenciaAndar: null })
		})

		it('dois vivos: nulo', async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			for (const _ of [1, 2]) {
				const emp = await criarEmpreendimento()
				await criarInteresse({
					clienteId: c.id,
					unidadeId: null,
					empreendimentoId: emp.id,
					preferenciaAndar: 'TERREO',
					corretorId: CORRETOR_ID,
				})
			}
			expect(await vivoDe(c.id)).toBeNull()
		})

		it('um vivo e um terminal: o vivo', async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			const e1 = await criarEmpreendimento()
			const e2 = await criarEmpreendimento()
			await criarInteresse({
				clienteId: c.id,
				unidadeId: null,
				empreendimentoId: e1.id,
				preferenciaAndar: 'TERREO',
				estado: 'NAO_SELECIONADO',
				corretorId: CORRETOR_ID,
			})
			const vivo = await criarInteresse({
				clienteId: c.id,
				unidadeId: null,
				empreendimentoId: e2.id,
				preferenciaAndar: 'INTERMEDIARIO',
				corretorId: CORRETOR_ID,
			})
			expect(await vivoDe(c.id)).toEqual({
				id: vivo.id,
				empreendimentoId: e2.id,
				preferenciaAndar: PreferenciaAndar.INTERMEDIARIO,
			})
		})

		it('sem corte de linhas: o vivo mais antigo entre muitos encerrados continua único', async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			const vivoEmp = await criarEmpreendimento()
			const vivo = await criarInteresse({
				clienteId: c.id,
				unidadeId: null,
				empreendimentoId: vivoEmp.id,
				preferenciaAndar: 'ULTIMO',
				corretorId: CORRETOR_ID,
				createdAt: em('01'),
			})
			for (let n = 0; n < 15; n++) {
				const emp = await criarEmpreendimento()
				await criarInteresse({
					clienteId: c.id,
					unidadeId: null,
					empreendimentoId: emp.id,
					preferenciaAndar: 'TERREO',
					estado: n % 2 ? 'CONVERTIDO' : 'NAO_SELECIONADO',
					corretorId: CORRETOR_ID,
					createdAt: em('10'),
				})
			}
			expect((await vivoDe(c.id))?.id).toBe(vivo.id)
		})

		it('os seis estados do enum: só os quatro de antes dos terminais contam como vivos', async () => {
			expect(Object.values(EstadoInteresse)).toHaveLength(6)
			const esperado: Record<string, boolean> = {}
			for (const estado of Object.values(EstadoInteresse)) {
				const emp = await criarEmpreendimento()
				const c = await criarCliente({ corretorId: CORRETOR_ID })
				const i = await criarInteresse({
					clienteId: c.id,
					unidadeId: null,
					empreendimentoId: emp.id,
					preferenciaAndar: 'TERREO',
					estado,
					corretorId: CORRETOR_ID,
				})
				const vivo = await vivoDe(c.id)
				esperado[estado] = vivo?.id === i.id
			}
			expect(esperado).toEqual({
				RECEBIDO: true,
				CONTATO_REALIZADO: true,
				VISITA_AGENDADA: true,
				UNIDADE_ESCOLHIDA: true,
				CONVERTIDO: false,
				NAO_SELECIONADO: false,
			})
		})

		it('alcance: o corretor da carteira lê o mesmo que o Gerente; o de outra carteira segue sem achar o cliente', async () => {
			const emp = await criarEmpreendimento()
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			await criarInteresse({
				clienteId: c.id,
				unidadeId: null,
				empreendimentoId: emp.id,
				preferenciaAndar: 'TERREO',
				corretorId: CORRETOR_ID,
			})
			expect(await vivoDe(c.id, corretor)).toEqual(await vivoDe(c.id))
			const erro = await erroDe(
				bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: c.id }, outroCorretor),
			)
			expect(erro).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
		})

		it('derivação pura: vivo sem empreendimento (legado) e dois vivos dão nulo; um vivo com empreendimento dá o objeto', () => {
			const base = { preferenciaAndar: null, estado: EstadoInteresse.RECEBIDO }
			expect(interesseVivoUnico([{ ...base, id: 'a', empreendimentoId: null }])).toBeNull()
			expect(
				interesseVivoUnico([
					{ ...base, id: 'a', empreendimentoId: 'e1' },
					{ ...base, id: 'b', empreendimentoId: 'e2' },
				]),
			).toBeNull()
			expect(
				interesseVivoUnico([
					{ ...base, id: 'a', empreendimentoId: 'e1', estado: EstadoInteresse.CONVERTIDO },
					{ ...base, id: 'b', empreendimentoId: 'e2' },
				]),
			).toEqual({ id: 'b', empreendimentoId: 'e2', preferenciaAndar: null })
		})
	})

	/**
	 * Task 106.5, E-3b: a B16 do Gerente mostra a pré-análise órfã, com os correspondentes ativos para atribuir (o
	 * indisponível vem marcado: é escolha do Gerente). A chave sai pela saída validada do usecase: o `z.object` a
	 * descartaria se o `outputSchema` não a declarasse.
	 */
	describe('preAnaliseOrfa', () => {
		const repo = new DrizzlePreAnaliseRepository()
		const abrir = async (clienteId: string, correspondenteId: string | null, encerrada = false) => {
			const pa = PreAnalise.abrir({ clienteId, correspondenteId, agora: em('20') })
			if (encerrada) pa.encerrar(em('21'))
			await repo.save(pa)
			return pa
		}

		it('a órfã aberta traz o id e os correspondentes ativos, por nome, com a disponibilidade', async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			const bia = await criarCorrespondente({ nome: 'Beatriz Lima', disponivel: false })
			await criarCorrespondente({ nome: 'Antônio Inativo', ativo: false })
			const pa = await abrir(c.id, null)

			const { preAnaliseOrfa } = await ler(c.id)

			expect(preAnaliseOrfa).toEqual({
				id: pa.id.value,
				correspondentes: [
					{ id: bia.id, nome: 'Beatriz Lima', disponivel: false },
					{ id: CORRESPONDENTE_ID, nome: 'Correspondente de Teste', disponivel: true },
				],
			})
		})

		it('a atribuída, a encerrada e o cliente sem pré-análise dão nulo', async () => {
			const atribuida = await criarCliente({ corretorId: CORRETOR_ID })
			const encerrada = await criarCliente({ corretorId: CORRETOR_ID })
			const sem = await criarCliente({ corretorId: CORRETOR_ID })
			await abrir(atribuida.id, CORRESPONDENTE_ID)
			await abrir(encerrada.id, null, true)

			expect((await ler(atribuida.id)).preAnaliseOrfa).toBeNull()
			expect((await ler(encerrada.id)).preAnaliseOrfa).toBeNull()
			expect((await ler(sem.id)).preAnaliseOrfa).toBeNull()
		})

		it('o corretor da carteira não recebe a órfã: atribuir é do Gerente', async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			await abrir(c.id, null)

			const lido = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: c.id }, corretor)

			expect(lido.preAnaliseOrfa).toBeNull()
		})
	})
})
