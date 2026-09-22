import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { EstadoUnidade } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { ETAPAS_ENCERRADAS_PROCESSO, EtapaProcesso } from '@financiamento/enums'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as HUB_REGISTRY } from '@hub/registry'
import {
	ABAS_DA_CARTEIRA,
	ABAS_DE_FINANCIAMENTO,
	ESTADOS_DA_FILA,
	ETAPAS_COMERCIAIS,
} from '@hub/repositories'
import {
	CarteiraDeClientes,
	DetalheDoCliente,
	FilaDeLeads,
	FilaDeProcessos,
	ListaDeNegociacoes,
} from '@hub/usecases'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { LiberarContinuacao } from '@lead/usecases'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { IniciarNegociacao } from '@negociacao/usecases'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import type { InstanceRegistry } from '@shared/types/Registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TipoSolicitacao } from '@solicitacao/enums'
import { INSTANCE_REGISTRY as SOLICITACAO_REGISTRY } from '@solicitacao/registry'
import { ConcessoesDeAcesso, MockConcessoesDeAcesso } from '@solicitacao/repositories'
import { AbrirSolicitacao, AprovarSolicitacao } from '@solicitacao/usecases'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	diasAtras,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import type { InjectionToken } from 'tsyringe-neo'

/**
 * Os cinco casos-limite que a revisão do wireframe expôs — task `Dados: casos-limite que o
 * wireframe expôs` (86e34d7yz). No desenho eram dados fictícios se contradizendo; em produção
 * cada um é um bug com efeito no cliente: lead recuperado duas vezes, corretor ligando para
 * quem já está com financiamento andando, duas famílias com a mesma unidade.
 *
 * Os casos cruzam agregados — lead, cliente, interesse, negociação, solicitação e o lado de
 * leitura do Hub —, e é por isso que moram num arquivo só em vez de espalhados: o que cada
 * teste afirma é a coerência **entre** eles, que nenhum teste de agregado enxerga sozinho.
 * Tudo contra o Postgres, porque três dos cinco só existem na consulta.
 */
const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')

/** As etapas como as tabelas as aceitam — o enum do domínio não é o literal da coluna. */
type EtapaNaTabela = NonNullable<Parameters<typeof criarNegociacao>[0]['etapa']>
type EtapaDoProcessoNaTabela = NonNullable<Parameters<typeof criarProcesso>[0]['etapa']>
const ETAPAS_DE_NEGOCIACAO = Object.values(EtapaNegociacao) as unknown as EtapaNaTabela[]
const ETAPAS_DE_PROCESSO = Object.values(EtapaProcesso) as unknown as EtapaDoProcessoNaTabela[]

/** Como no teste de corrida de `AbrirSolicitacao`: nenhum caso aqui pede acesso a documento. */
const CONCESSOES_DE_ACESSO_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConcessoesDeAcesso, instance: MockConcessoesDeAcesso }],
	integration: [{ token: ConcessoesDeAcesso, instance: MockConcessoesDeAcesso }],
	real: [{ token: ConcessoesDeAcesso, instance: MockConcessoesDeAcesso }],
}

describe('casos-limite que o wireframe expôs', () => {
	let bed: TestBed
	let clientes: ClienteRepository
	let leads: LeadRepository
	let jornadas: JornadaRepository
	let interesses: InteresseRepository
	let negociacoes: NegociacaoRepository
	let unidades: UnidadeRepository
	/** Um empreendimento por teste, criado na primeira unidade que alguém pedir. */
	let empreendimentoDoTeste: string | null = null

	const fila = (input: object = {}) => bed.resolve<FilaDeLeads>(FilaDeLeads).execute(input, admin)
	const carteira = (input: object = {}) =>
		bed.resolve<CarteiraDeClientes>(CarteiraDeClientes).execute(input, admin)
	const detalhe = (id: string) => bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id }, admin)
	const processos = (input: object = {}) =>
		bed.resolve<FilaDeProcessos>(FilaDeProcessos).execute(input, admin)
	const listaDeNegociacoes = (aba: string) =>
		bed.resolve<ListaDeNegociacoes>(ListaDeNegociacoes).execute({ aba }, admin)

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				HUB_REGISTRY,
				LEAD_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				INTERESSE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				ESTOQUE_REGISTRY,
				EQUIPE_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				SOLICITACAO_REGISTRY,
				CONCESSOES_DE_ACESSO_REGISTRY,
			],
			tables: TABELAS,
		})
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
		clientes = bed.resolve(ClienteRepository)
		leads = bed.resolve(LeadRepository)
		jornadas = bed.resolve(JornadaRepository)
		interesses = bed.resolve(InteresseRepository)
		negociacoes = bed.resolve(NegociacaoRepository)
		unidades = bed.resolve(UnidadeRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoDoTeste = null
	})

	afterAll(() => bed.destroy())

	/**
	 * O banco recusa `RECUPERADO` sem rastro (CHECK `lead_recuperado_exige_rastro`), então
	 * quem semeia esse estado semeia motivo, autor e data junto.
	 */
	const semearLead = (clienteId: string, estado: string, extra: Record<string, unknown> = {}) =>
		criarLead({
			clienteId,
			estado,
			...(estado === EstadoLead.RECUPERADO
				? {
						motivoLiberacao: 'dívida quitada',
						liberadoPor: CORRETOR_ID,
						liberadoEm: diasAtras(1, AGORA),
					}
				: {}),
			...extra,
		})

	/** O cliente bloqueado no Serasa como ele nasce: jornada travada e lead aberto. */
	async function clienteBloqueado(cpf: string) {
		const cliente = Cliente.create({ cpf, corretorId: CORRETOR_ID })
		await clientes.save(cliente)

		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		const jornada = Jornada.create({ clienteId: cliente.id.value })
		jornada.serasaBloqueou()
		await jornadas.save(jornada)

		return { clienteId: cliente.id.value, leadId: lead.id.value }
	}

	/** Uma negociação viva com a unidade dela presa, como estaria na vida real. */
	async function negociacaoViva(clienteId: string, numero: string) {
		const unidadeId = await semearUnidadeLivre(numero)
		await unidades.updateState(unidadeId, EstadoUnidade.DISPONIVEL, EstadoUnidade.EM_NEGOCIACAO, null)

		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacao = Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		return { negociacaoId: negociacao.id.value, unidadeId }
	}

	async function semearUnidadeLivre(numero: string, empreendimento?: string) {
		empreendimentoDoTeste ??= (await criarEmpreendimento({ nome: 'Vista Norte' })).id
		const unidade = await criarUnidade(empreendimento ?? empreendimentoDoTeste, { bloco: 'T1', numero })
		return unidade.id
	}

	describe('1 · lead liberado continua na fila', () => {
		it('a liberação troca o bucket do lead na mesma leitura que monta a lista', async () => {
			const { leadId } = await clienteBloqueado('52998224725')

			expect((await fila()).contagem).toMatchObject({ TODOS: 1, NOVO: 1, RECUPERADO: 0 })

			await bed
				.resolve<LiberarContinuacao>(LiberarContinuacao)
				.execute({ id: leadId, motivo: 'Cliente quitou a dívida e apresentou o comprovante' }, corretor)

			const depois = await fila()
			expect(depois.contagem).toMatchObject({ TODOS: 1, NOVO: 0, RECUPERADO: 1 })
			expect(depois.leads.map(l => l.estado)).toEqual(['RECUPERADO'])
		})

		it('liberar duas vezes não deixa dois eventos de auditoria contraditórios sobre o mesmo lead', async () => {
			const { leadId } = await clienteBloqueado('15350946056')
			const liberar = () =>
				bed
					.resolve<LiberarContinuacao>(LiberarContinuacao)
					.execute({ id: leadId, motivo: 'Cliente quitou a dívida' }, corretor)

			await liberar()
			const segunda = await tryCatchAsync(liberar)

			expect((segunda.error as BaseError).code).toBe('TRANSICAO_INVALIDA')
			expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.RECUPERADO)
			expect(await eventosDe('liberar_continuacao')).toHaveLength(1)
		})
	})

	describe('2 · cliente em dois estágios ao mesmo tempo', () => {
		/** O caso do desenho: a mesma pessoa esperando contato e com financiamento andando. */
		async function emDoisEstagios(nome: string, estadoDoLead = 'CONTATO_PENDENTE') {
			const cliente = await criarCliente({ nome, corretorId: CORRETOR_ID })
			await semearLead(cliente.id, estadoDoLead)
			const unidade = await criarUnidade(await empreendimento(), { numero: '401', estado: 'EM_NEGOCIACAO' })
			const negociacao = await criarNegociacao({
				clienteId: cliente.id,
				unidadeId: unidade.id,
				corretorId: CORRETOR_ID,
				correspondenteId: CORRESPONDENTE_ID,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			})
			await criarProcesso({ negociacaoId: negociacao.id, abertoPor: CORRESPONDENTE_ID, etapa: 'EM_ANALISE' })
			return cliente
		}

		const empreendimento = async () =>
			(empreendimentoDoTeste ??= (await criarEmpreendimento({ nome: 'Vista Norte' })).id)

		it('quem já tem negociação viva sai da fila de recuperação — lista, contagem e indicador', async () => {
			const santos = await emDoisEstagios('Ana Paula Santos')
			const moreira = await criarCliente({ nome: 'Ana Paula Moreira', corretorId: CORRETOR_ID })
			await semearLead(moreira.id, 'CONTATO_PENDENTE')

			const tela = await fila()

			expect(tela.leads.map(l => l.nome)).toEqual(['Ana Paula Moreira'])
			expect(tela.contagem).toMatchObject({ TODOS: 1, CONTATO_PENDENTE: 1 })
			expect(tela.indicadores).toMatchObject({ naFila: 1, contatoPendente: 1 })

			const { clientes: naCarteira } = await carteira()
			expect(naCarteira.find(c => c.id === santos.id)?.etapa).toBe('FINANCIAMENTO')
		})

		it('a recuperação do mês continua contando quem já foi recuperado e está negociando', async () => {
			await emDoisEstagios('Ana Paula Santos', 'RECUPERADO')

			const tela = await fila()

			expect(tela.contagem).toMatchObject({ TODOS: 0, RECUPERADO: 0 })
			expect(tela.indicadores.recuperadosNoMes).toBe(1)
		})

		it('negociação encerrada devolve o lead à fila: ela deriva do estágio, não de uma marca no lead', async () => {
			const cliente = await criarCliente({ nome: 'Letícia Farias', corretorId: CORRETOR_ID })
			await semearLead(cliente.id, 'CONTATO_PENDENTE')
			const unidade = await criarUnidade(await empreendimento(), { numero: '402' })
			await criarNegociacao({
				clienteId: cliente.id,
				unidadeId: unidade.id,
				corretorId: CORRETOR_ID,
				etapa: 'CANCELADA',
			})

			expect((await fila()).leads.map(l => l.nome)).toEqual(['Letícia Farias'])
		})
	})

	describe('3 · troca apontando para unidade ocupada', () => {
		it('a segunda troca para a mesma unidade não abre: ela já está presa ao primeiro pedido', async () => {
			const primeiro = await criarCliente({ nome: 'Carlos Henrique Lima', corretorId: CORRETOR_ID })
			const segundo = await criarCliente({ nome: 'Juliana Prado', corretorId: CORRETOR_ID })
			const a = await negociacaoViva(primeiro.id, '101')
			const b = await negociacaoViva(segundo.id, '102')
			const disputada = await semearUnidadeLivre('610')

			const pedir = (negociacaoId: string) =>
				bed.resolve<AbrirSolicitacao>(AbrirSolicitacao).execute(
					{
						negociacaoId,
						tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
						motivo: 'cliente preferiu o andar mais alto',
						unidadeNovaId: disputada,
					},
					corretor,
				)

			await pedir(a.negociacaoId)
			const segunda = await tryCatchAsync(() => pedir(b.negociacaoId))

			expect(['UNIDADE_JA_EM_NEGOCIACAO', 'UNIDADE_INDISPONIVEL']).toContain(
				(segunda.error as BaseError).code,
			)
			expect((await unidades.findById(disputada))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('aprovar a troca reaponta a negociação e devolve a unidade antiga ao estoque', async () => {
			const cliente = await criarCliente({ nome: 'Carlos Henrique Lima', corretorId: CORRETOR_ID })
			const { negociacaoId, unidadeId } = await negociacaoViva(cliente.id, '103')
			const nova = await semearUnidadeLivre('611')

			const { id } = await bed.resolve<AbrirSolicitacao>(AbrirSolicitacao).execute(
				{
					negociacaoId,
					tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
					motivo: 'cliente preferiu o andar mais alto',
					unidadeNovaId: nova,
				},
				corretor,
			)
			await bed.resolve<AprovarSolicitacao>(AprovarSolicitacao).execute({ id }, admin)

			expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(nova)
			expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			expect((await unidades.findById(nova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('a unidade pedida não some do estoque enquanto a decisão não sai: bloquear recusa quem já está em negociação', async () => {
			const cliente = await criarCliente({ nome: 'Juliana Prado', corretorId: CORRETOR_ID })
			const { negociacaoId } = await negociacaoViva(cliente.id, '104')
			const nova = await semearUnidadeLivre('612')

			await bed.resolve<AbrirSolicitacao>(AbrirSolicitacao).execute(
				{
					negociacaoId,
					tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
					motivo: 'cliente preferiu o andar mais alto',
					unidadeNovaId: nova,
				},
				corretor,
			)

			const unidade = await unidades.findById(nova)
			expect(() => unidade?.bloquear('reforma')).toThrow()
		})
	})

	describe('4 · mesma pessoa em empreendimentos diferentes', () => {
		/**
		 * A Letícia do desenho: interesse vivo em dois empreendimentos ao mesmo tempo. O
		 * `updatedAt` entra explícito porque é ele que decide qual dos dois as telas mostram
		 * — empatado, a resposta seria sorteada.
		 */
		async function comDoisInteresses(nome: string) {
			const cliente = await criarCliente({ nome, corretorId: CORRETOR_ID })
			const vistaNorte = await criarEmpreendimento({ nome: 'Vista Norte' })
			const reservaDoVale = await criarEmpreendimento({ nome: 'Reserva do Vale' })
			const unidadeA = await criarUnidade(vistaNorte.id, { bloco: 'T1', numero: '201' })
			const unidadeB = await criarUnidade(reservaDoVale.id, { bloco: 'T2', numero: '704' })

			const antigo = await criarInteresse({
				clienteId: cliente.id,
				unidadeId: unidadeA.id,
				corretorId: CORRETOR_ID,
				updatedAt: diasAtras(3, AGORA),
			})
			const recente = await criarInteresse({
				clienteId: cliente.id,
				unidadeId: unidadeB.id,
				corretorId: CORRETOR_ID,
				estado: 'UNIDADE_ESCOLHIDA',
				updatedAt: diasAtras(1, AGORA),
			})

			return { cliente, antigo, recente }
		}

		it('dois interesses vivos: carteira e detalhe apontam a mesma unidade, e o detalhe conta os dois', async () => {
			const { cliente } = await comDoisInteresses('Letícia Farias')

			const naCarteira = (await carteira()).clientes.find(c => c.id === cliente.id)
			const tela = await detalhe(cliente.id)

			expect(naCarteira?.unidade).toBe('Reserva do Vale · T2 · 704')
			expect(tela.unidade).not.toBeNull()
			expect(naCarteira?.unidade).toBe(
				`${tela.unidade?.empreendimento} · ${tela.unidade?.bloco} · ${tela.unidade?.numero}`,
			)
			expect(tela.contagem.interesses).toBe(2)
		})

		it('iniciar a negociação encerra os interesses concorrentes e sobra um vínculo só', async () => {
			const { cliente, antigo, recente } = await comDoisInteresses('Letícia Farias')

			await bed.resolve<IniciarNegociacao>(IniciarNegociacao).execute({ interesseId: recente.id }, corretor)

			const vivos = await interesses.findVivosDoCliente(cliente.id)
			expect(vivos).toHaveLength(0)
			expect((await interesses.findById(antigo.id))?.estado).toBe(EstadoInteresse.NAO_SELECIONADO)
			expect((await interesses.findById(recente.id))?.estado).toBe(EstadoInteresse.CONVERTIDO)

			const naCarteira = (await carteira()).clientes.find(c => c.id === cliente.id)
			expect(naCarteira?.unidade).toBe('Reserva do Vale · T2 · 704')
			expect(naCarteira?.etapa).toBe('NEGOCIACAO_INICIADA')
		})
	})

	describe('5 · contagem de filtro que não fecha com o total', () => {
		it('todo estado do lead tem bucket na fila, menos o que a fila exclui de propósito', () => {
			expect([...ESTADOS_DA_FILA].sort()).toEqual(
				Object.values(EstadoLead)
					.filter(estado => estado !== EstadoLead.SEM_POSSIBILIDADE)
					.sort(),
			)
		})

		it('toda etapa comercial tem aba na carteira, e nenhuma aba inventa etapa', () => {
			expect(Object.values(ABAS_DA_CARTEIRA).flat().sort()).toEqual([...ETAPAS_COMERCIAIS].sort())
		})

		it('toda etapa viva do processo tem aba no financiamento', () => {
			const vivas = Object.values(EtapaProcesso).filter(etapa => !ETAPAS_ENCERRADAS_PROCESSO.has(etapa))
			expect([...Object.values(ABAS_DE_FINANCIAMENTO)].sort()).toEqual(
				vivas.map(String).sort() as (typeof ABAS_DE_FINANCIAMENTO)[keyof typeof ABAS_DE_FINANCIAMENTO][],
			)
		})

		it('a fila de leads: com um lead em cada estado, a soma das abas é o total', async () => {
			for (const estado of Object.values(EstadoLead)) {
				const cliente = await criarCliente({ nome: `Lead ${estado}`, corretorId: CORRETOR_ID })
				await semearLead(cliente.id, estado)
			}

			const { contagem, leads } = await fila()
			const { TODOS, ...abas } = contagem

			expect(Object.values(abas).reduce((a, b) => a + b, 0)).toBe(TODOS)
			expect(TODOS).toBe(Object.values(EstadoLead).length - 1)
			expect(leads.map(l => l.estado)).not.toContain('SEM_POSSIBILIDADE')
		})

		it('a carteira: com um cliente em cada etapa, a soma das abas é o total', async () => {
			const empreendimento = await criarEmpreendimento({ nome: 'Vista Norte' })
			let numero = 500
			const comEtapa = async (etapa: EtapaNaTabela, comProcesso?: EtapaDoProcessoNaTabela) => {
				const cliente = await criarCliente({ nome: `Cliente ${etapa}`, corretorId: CORRETOR_ID })
				const unidade = await criarUnidade(empreendimento.id, { numero: String(numero++) })
				const negociacao = await criarNegociacao({
					clienteId: cliente.id,
					unidadeId: unidade.id,
					corretorId: CORRETOR_ID,
					etapa,
				})
				if (comProcesso) {
					await criarProcesso({
						negociacaoId: negociacao.id,
						abertoPor: CORRESPONDENTE_ID,
						etapa: comProcesso,
					})
				}
			}

			for (const etapa of ETAPAS_DE_NEGOCIACAO) await comEtapa(etapa)
			await comEtapa('FINANCIAMENTO_EM_ANDAMENTO', 'PENDENCIA')
			const semNada = await criarCliente({ nome: 'Cliente sem negociação', corretorId: CORRETOR_ID })

			const { contagem, clientes: linhas } = await carteira()
			const { TODOS, ...abas } = contagem

			expect(Object.values(abas).reduce((a, b) => a + b, 0)).toBe(TODOS)
			expect(linhas.find(c => c.id === semNada.id)?.etapa).toBe('SEM_NEGOCIACAO')
		})

		it('o financiamento: com um processo em cada etapa viva e um encerrado, a soma das abas é o total', async () => {
			const empreendimento = await criarEmpreendimento({ nome: 'Reserva do Vale' })
			let numero = 800
			const comProcesso = async (etapa: EtapaDoProcessoNaTabela, encerradoEm: Date | null = null) => {
				const cliente = await criarCliente({ nome: `Processo ${etapa}`, corretorId: CORRETOR_ID })
				const unidade = await criarUnidade(empreendimento.id, { numero: String(numero++) })
				const negociacao = await criarNegociacao({
					clienteId: cliente.id,
					unidadeId: unidade.id,
					corretorId: CORRETOR_ID,
					correspondenteId: CORRESPONDENTE_ID,
					etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				})
				await criarProcesso({
					negociacaoId: negociacao.id,
					abertoPor: CORRESPONDENTE_ID,
					etapa,
					encerradoEm,
				})
			}

			for (const etapa of ETAPAS_DE_PROCESSO) {
				const encerrada = ETAPAS_ENCERRADAS_PROCESSO.has(etapa as EtapaProcesso)
				await comProcesso(etapa, encerrada ? diasAtras(2, AGORA) : null)
			}

			const { contagem } = await processos()
			const { TODOS, ...abas } = contagem

			expect(Object.values(abas).reduce((a, b) => a + b, 0)).toBe(TODOS)
			expect(TODOS).toBe(Object.values(EtapaProcesso).length - ETAPAS_ENCERRADAS_PROCESSO.size)
		})

		it('as negociações: ativas, concluídas e canceladas repartem todas, sem sobra nem duplicata', async () => {
			const empreendimento = await criarEmpreendimento({ nome: 'Vista Norte' })
			let numero = 900
			for (const etapa of ETAPAS_DE_NEGOCIACAO) {
				const cliente = await criarCliente({ nome: `Negociação ${etapa}`, corretorId: CORRETOR_ID })
				const unidade = await criarUnidade(empreendimento.id, { numero: String(numero++) })
				await criarNegociacao({
					clienteId: cliente.id,
					unidadeId: unidade.id,
					corretorId: CORRETOR_ID,
					etapa,
				})
			}

			const { contagem } = await listaDeNegociacoes('ATIVAS')

			expect(contagem.ATIVAS + contagem.CONCLUIDAS + contagem.CANCELADAS).toBe(ETAPAS_DE_NEGOCIACAO.length)
			expect(contagem.AGUARDANDO_DECISAO).toBeLessThanOrEqual(contagem.ATIVAS)
		})

		it('filtrar por aba devolve exatamente o que a contagem daquela aba diz', async () => {
			for (const estado of Object.values(EstadoLead)) {
				const cliente = await criarCliente({ nome: `Lead ${estado}`, corretorId: CORRETOR_ID })
				await semearLead(cliente.id, estado)
			}

			for (const estado of ESTADOS_DA_FILA) {
				const tela = await fila({ estado })
				expect(tela.leads).toHaveLength(tela.contagem[estado])
			}
		})
	})
})
