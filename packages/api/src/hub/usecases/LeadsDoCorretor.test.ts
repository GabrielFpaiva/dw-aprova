import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { TETO_DE_TENTATIVAS } from '@credito/regras'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { consultaSerasa, conversa, envioDeLead, jornada } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	BUREAU_MOCK_REGISTRY,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'
import { LeadsDoCorretor } from './LeadsDoCorretor'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('hub · B02 leads do corretor', () => {
	let bed: TestBed
	const ler = (input = {}, ctx = corretor) =>
		bed.resolve<LeadsDoCorretor>(LeadsDoCorretor).execute(input, ctx)

	/** Um cliente da carteira com lead no estado pedido. */
	const lead = async (nome: string, estado: Parameters<typeof criarLead>[0]['estado'], dias = 0) => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome })
		return criarLead({ clienteId: cliente.id, estado, updatedAt: diasAtras(dias) })
	}

	/** A jornada bloqueada pelo bureau (antes da task 58) do cliente de nome `nome`: o que o "Liberar" destrava. */
	const bloquear = async (nome: string) => {
		await db.execute(sql`
			insert into jornada (id, cliente_id, estado)
			select ${randomUUID()}, id, 'BLOQUEADO_CORRETOR' from cliente where nome = ${nome}
		`)
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, BUREAU_MOCK_REGISTRY],
			tables: TABELAS,
		})
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(() => bed.destroy())

	it('só o corretor lê', async () => {
		for (const ctx of [
			gerente,
			{ usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
		]) {
			const { error } = await tryCatchAsync(() => ler({}, ctx))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('traz só os leads da carteira dele, com o CPF mascarado', async () => {
		const ana = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Moreira', cpf: '12331812345' })
		await criarLead({ clienteId: ana.id, estado: 'CONTATO_PENDENTE' })
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		await criarLead({ clienteId: deOutro.id, estado: 'NOVO' })

		const { leads } = await ler()

		expect(leads).toHaveLength(1)
		expect(leads[0]?.cliente).toBe('Ana Paula Moreira')
		expect(leads[0]?.cpf).toBe('•••.318.•••-••')
	})

	it('"lead": só aquele, mesmo fora da primeira página; o de outro corretor não vem (task 130.7)', async () => {
		for (let i = 0; i < 10; i++) await lead(`Mariana ${i}`, 'NOVO', 20 - i)
		const recente = await lead('Ana', 'NOVO')
		const doOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'Ana' })
		const alheio = await criarLead({ clienteId: doOutro.id, estado: 'NOVO' })

		expect((await ler({ busca: 'Ana' })).leads.map(l => l.id)).not.toContain(recente.id)
		expect((await ler({ lead: recente.id })).leads.map(l => l.id)).toEqual([recente.id])
		expect((await ler({ lead: alheio.id })).leads).toEqual([])
	})

	it('conta por estado, incluindo o "sem possibilidade" que a aba do corretor mostra', async () => {
		await lead('Novo 1', 'NOVO')
		await lead('Novo 2', 'NOVO')
		await lead('Pendente', 'CONTATO_PENDENTE')
		await lead('Realizado', 'CONTATO_REALIZADO')
		await lead('Avaliação', 'EM_AVALIACAO')
		await lead('Encerrado', 'SEM_POSSIBILIDADE')

		const { contagem } = await ler()

		expect(contagem.TODOS).toBe(6)
		expect(contagem.NOVO).toBe(2)
		expect(contagem.SEM_POSSIBILIDADE).toBe(1)
	})

	it('a aba filtra a lista, mas não a contagem', async () => {
		await lead('Novo', 'NOVO')
		await lead('Pendente', 'CONTATO_PENDENTE')

		const { leads, contagem } = await ler({ estado: 'NOVO' })

		expect(leads.map(l => l.cliente)).toEqual(['Novo'])
		expect(contagem.TODOS).toBe(2)
	})

	/**
	 * O botão "Mais recentes / Mais antigos" da B02 (pedido da Jhulyenne, 17/11): o lead cadastrado por último
	 * ficava na última página. A ordem é pela entrada do lead (`created_at`), não pela última mudança, e não
	 * recorta nada. Sem ordem, a de antes (o mais parado primeiro), para o site de antes não mudar.
	 */
	describe('ordem da fila', () => {
		/** Um lead que entrou há `criado` dias e foi mexido há `mexido`. */
		const entrou = async (nome: string, criado: number, mexido = criado) => {
			const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome })
			return criarLead({
				clienteId: cliente.id,
				estado: 'NOVO',
				createdAt: diasAtras(criado),
				updatedAt: diasAtras(mexido),
			})
		}
		const semear = async () => {
			await entrou('Antigo', 10)
			await entrou('De ontem', 1)
			await entrou('Criado há 3, mexido hoje', 3, 0)
		}

		it('sem ordem, a de antes: o mais parado primeiro, e a leitura diz que não ordenou', async () => {
			await semear()

			const lida = await ler()
			expect(lida.leads.map(l => l.cliente)).toEqual(['Antigo', 'De ontem', 'Criado há 3, mexido hoje'])
			expect(lida.ordem).toBeNull()
		})

		it('"RECENTES": o cadastrado por último primeiro, e a leitura diz a ordem que aplicou', async () => {
			await semear()

			const lida = await ler({ ordem: 'RECENTES' })
			expect(lida.leads.map(l => l.cliente)).toEqual(['De ontem', 'Criado há 3, mexido hoje', 'Antigo'])
			expect(lida.ordem).toBe('RECENTES')
			expect(lida.contagem).toEqual((await ler()).contagem)
		})

		it('"ANTIGOS": o cadastrado primeiro no topo', async () => {
			await semear()

			const lida = await ler({ ordem: 'ANTIGOS' })
			expect(lida.leads.map(l => l.cliente)).toEqual(['Antigo', 'Criado há 3, mexido hoje', 'De ontem'])
			expect(lida.ordem).toBe('ANTIGOS')
		})

		it('soma com a aba, e uma ordem desconhecida é ignorada', async () => {
			await semear()
			await lead('Pendente de hoje', 'CONTATO_PENDENTE')

			const novos = await ler({ ordem: 'RECENTES', estado: 'NOVO' })
			expect(novos.leads.map(l => l.cliente)).toEqual(['De ontem', 'Criado há 3, mexido hoje', 'Antigo'])
			const ignorada = await ler({ ordem: 'ORDEM_DO_FUTURO' })
			expect(ignorada.ordem).toBeNull()
			expect(ignorada.leads[0]?.cliente).toBe('Antigo')
		})
	})

	it('podeEncerrar: verdadeiro nas etapas vivas, falso no sem possibilidade', async () => {
		await lead('Novo', 'NOVO')
		await lead('Pendente', 'CONTATO_PENDENTE')
		await lead('Realizado', 'CONTATO_REALIZADO')
		await lead('Avaliacao', 'EM_AVALIACAO')
		await lead('Encerrado', 'SEM_POSSIBILIDADE')

		const { leads } = await ler()

		expect(leads.map(l => [l.cliente, l.podeEncerrar]).sort()).toEqual([
			['Avaliacao', true],
			['Encerrado', false],
			['Novo', true],
			['Pendente', true],
			['Realizado', true],
		])
	})

	it('o lead sem possibilidade não pode ser liberado: só reaberto', async () => {
		await lead('Encerrado', 'SEM_POSSIBILIDADE')
		await lead('Pendente', 'CONTATO_PENDENTE')
		for (const nome of ['Encerrado', 'Pendente']) await bloquear(nome)

		const { leads } = await ler()
		const encerrado = leads.find(l => l.cliente === 'Encerrado')
		const pendente = leads.find(l => l.cliente === 'Pendente')

		expect(encerrado?.podeLiberar).toBe(false)
		expect(encerrado?.proximoContato).toBe('CONTATO_PENDENTE')
		expect(pendente?.podeLiberar).toBe(true)
		expect(pendente?.proximoContato).toBe('CONTATO_REALIZADO')
	})

	/**
	 * Task 58: o Serasa saiu do fluxo, e a fila não fala mais de consulta de crédito. O lead cuja jornada
	 * ficou em `CPF_INFORMADO` ou `BLOQUEADO_CORRETOR` antes disso se libera na mão, e nenhuma linha diz
	 * "consulta pendente" nem "reprovado na consulta".
	 *
	 * Review da #183: o "Liberar" só aparece onde há o que liberar. Desde a task 60 todo cliente nasce com
	 * lead e o lead vivo não segura a negociação: sem jornada (o app não cria mais jornada, o Hub nunca
	 * criou) ou com a jornada já adiante, liberar não destrava nada, e o do app dava 409.
	 */
	describe('sem a análise de crédito na fila', () => {
		const comJornada = async (nome: string, estado: string, cpf: string, tentativas?: number) => {
			const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome, cpf, origem: 'HUB' })
			await criarLead({ clienteId: cliente.id, estado: 'NOVO' })
			await db.insert(jornada).values({ id: randomUUID(), clienteId: cliente.id, estado })
			if (tentativas) {
				const em = new Date()
				await db.insert(consultaSerasa).values({
					id: randomUUID(),
					cpf,
					resultado: 'FALHOU',
					consultadaEm: em,
					validaAte: em,
					tentativas,
					consentimento: true,
				})
			}
		}

		it('bloqueado e consulta sem resposta (no teto ou não) se liberam, sem motivo do bureau', async () => {
			await comJornada('Reprovado', 'BLOQUEADO_CORRETOR', '52998224725')
			await comJornada('Pendente', 'CPF_INFORMADO', '39053344705', 1)
			await comJornada('Esgotado', 'CPF_INFORMADO', '15350946056', TETO_DE_TENTATIVAS)

			const { leads } = await ler()

			expect(leads).toHaveLength(3)
			for (const linha of leads) {
				expect(linha).toMatchObject({ motivoDoBloqueio: null, podeLiberar: true })
				expect(linha).not.toHaveProperty('creditoPendente')
			}
		})

		it('sem jornada (do app ou do Hub) e com a jornada já adiante, não há o que liberar', async () => {
			const doApp = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Do app', origem: 'APP' })
			await criarLead({ clienteId: doApp.id, estado: 'NOVO', corretorOrigemId: CORRETOR_ID })
			const doHub = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Do Hub', origem: 'HUB' })
			await criarLead({ clienteId: doHub.id, estado: 'CONTATO_PENDENTE' })
			await comJornada('Já seguiu', 'PODE_CONTINUAR', '11144477735')

			const { leads } = await ler()

			expect(leads.map(l => [l.cliente, l.podeLiberar]).sort()).toEqual([
				['Do Hub', false],
				['Do app', false],
				['Já seguiu', false],
			])
		})
	})

	it('em avaliação não tem para onde registrar: só liberar ou encerrar', async () => {
		await lead('Avaliação', 'EM_AVALIACAO')
		await bloquear('Avaliação')

		const { leads } = await ler()

		expect(leads[0]?.proximoContato).toBeNull()
		expect(leads[0]?.podeLiberar).toBe(true)
	})

	it('quem já tem negociação viva saiu da fila', async () => {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const unidade = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Já comprando' })
		await criarLead({ clienteId: cliente.id, estado: 'CONTATO_PENDENTE' })
		await criarNegociacao({ clienteId: cliente.id, unidadeId: unidade.id, corretorId: CORRETOR_ID })

		const { leads, contagem } = await ler()

		expect(leads).toHaveLength(0)
		expect(contagem.TODOS).toBe(0)
	})

	it('ordena pela espera: o mais parado primeiro', async () => {
		await lead('Recente', 'CONTATO_PENDENTE', 1)
		await lead('Antigo', 'CONTATO_PENDENTE', 6)
		await lead('Meio', 'CONTATO_PENDENTE', 3)

		const { leads } = await ler()

		expect(leads.map(l => l.cliente)).toEqual(['Antigo', 'Meio', 'Recente'])
	})

	describe('o envio do Gerente (task 63)', () => {
		const MIN = 60 * 1000
		const envio = async (
			leadId: string,
			dados: { corretorId?: string; enviadaHaMin?: number; aceita?: boolean; recusada?: boolean } = {},
		) => {
			const enviadaEm = new Date(Date.now() - (dados.enviadaHaMin ?? 1) * MIN)
			const id = randomUUID()
			await db.insert(envioDeLead).values({
				id,
				leadId,
				corretorId: dados.corretorId ?? CORRETOR_ID,
				enviadoPor: ADMIN_ID,
				enviadaEm,
				expiraEm: new Date(enviadaEm.getTime() + 5 * MIN),
				aceitaEm: dados.aceita ? new Date() : null,
				recusadaEm: dados.recusada ? new Date() : null,
			})
			return id
		}
		const semCorretor = async (nome: string, estado: Parameters<typeof criarLead>[0]['estado'] = 'NOVO') => {
			const cliente = await criarCliente({ corretorId: null, nome })
			return criarLead({ clienteId: cliente.id, estado })
		}

		it('traz os envios aguardando para ele, com o prazo e quem enviou; não os outros', async () => {
			const vivo = await envio((await semCorretor('Vivo')).id, { enviadaHaMin: 2 })
			await envio((await semCorretor('Expirado')).id, { enviadaHaMin: 6 })
			await envio((await semCorretor('Recusado')).id, { recusada: true })
			await envio((await semCorretor('De outro')).id, { corretorId: OUTRO_CORRETOR })
			await envio((await semCorretor('Encerrado', 'SEM_POSSIBILIDADE')).id)
			const capturado = await criarLeadDaCaptura({ nome: 'Da Captura', origem: 'INSTAGRAM' })
			const daCaptura = await envio(capturado.id)

			const { enviados, leads } = await ler()

			expect(enviados.map(e => [e.envioId, e.cliente, e.enviadoPor])).toEqual([
				[vivo, 'Vivo', 'Admin Geral de Teste'],
				[daCaptura, 'Da Captura', 'Admin Geral de Teste'],
			])
			expect(enviados[1]?.origem).toBe('INSTAGRAM')
			expect(enviados[0]?.expiraEm.getTime()).toBeGreaterThan(Date.now())
			// o envio não põe o lead na fila dele antes do aceite
			expect(leads).toEqual([])
		})

		/** Task 130.7: o que a folha do celular mostra antes do aceite. */
		describe('o que a pessoa procura e o anúncio (task 130.7)', () => {
			const conversaDo = (leadId: string, dados: Partial<typeof conversa.$inferInsert> = {}) =>
				db.insert(conversa).values({
					id: randomUUID(),
					canal: 'INSTAGRAM',
					contato: randomUUID(),
					estado: 'COM_PESSOA',
					leadId,
					...dados,
				})

			it('vêm da conversa mais recente da Duda', async () => {
				const l = await criarLeadDaCaptura({ nome: 'Juliana Prado' })
				await conversaDo(l.id, { interesse: 'Casa no Bessa', createdAt: diasAtras(3) })
				await conversaDo(l.id, {
					interesse: '2 quartos em Mangabeira',
					anuncioId: '1202',
					anuncioTitulo: 'Use seu FGTS na entrada',
				})
				await envio(l.id)

				const [enviado] = (await ler()).enviados
				expect(enviado?.procura).toBe('2 quartos em Mangabeira')
				expect(enviado?.anuncio).toBe('Use seu FGTS na entrada')
			})

			it('sem conversa, o anúncio é o do lead, e o que procura fica nulo', async () => {
				const l = await criarLeadDaCaptura({ nome: 'Da Captura' })
				await db.execute(sql`update lead set anuncio = '1202 · Saia do aluguel' where id = ${l.id}`)
				await envio(l.id)

				const [enviado] = (await ler()).enviados
				expect(enviado).toMatchObject({ procura: null, anuncio: 'Saia do aluguel' })
			})

			it('a renda, a restrição e a observação do lead não saem na leitura do envio', async () => {
				const l = await criarLeadDaCaptura({ nome: 'Com renda' })
				await conversaDo(l.id, { interesse: '2 quartos', rendaCentavos: 345_600, restricaoNoNome: true })
				await db.execute(
					sql`update lead set observacao = 'Renda de R$ 3.456. Tem restrição no nome.' where id = ${l.id}`,
				)
				await envio(l.id)

				const { enviados } = await ler()
				expect(Object.keys(enviados[0] ?? {}).sort()).toEqual([
					'anuncio',
					'cliente',
					'enviadoPor',
					'envioId',
					'expiraEm',
					'leadId',
					'origem',
					'procura',
				])
				expect(JSON.stringify(enviados)).not.toMatch(/3\.?456|restri/i)
			})
		})

		it('a leitura traz o seu agora, para a tela contar o prazo pelo relógio do servidor (review da #189)', async () => {
			const antes = Date.now()
			const { agora } = await ler()
			expect(agora.getTime()).toBeGreaterThanOrEqual(antes)
			expect(agora.getTime()).toBeLessThanOrEqual(Date.now())
		})

		it('o lead que abriu negociação no meio do prazo sai dos enviados', async () => {
			const l = await semCorretor('Negociando')
			await envio(l.id)
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
			await criarNegociacao({ clienteId: l.clienteId, unidadeId, corretorId: OUTRO_CORRETOR })

			expect((await ler()).enviados).toEqual([])
		})

		it('o lead da captura de que ele é responsável entra na fila, sem CPF e com o WhatsApp', async () => {
			await criarLeadDaCaptura({ nome: 'Carla', telefone: '83999998888', responsavelId: CORRETOR_ID })
			await criarLeadDaCaptura({ nome: 'De outro', responsavelId: OUTRO_CORRETOR })

			const { leads, contagem } = await ler()

			expect(leads.map(l => [l.cliente, l.clienteId, l.cpf, l.telefone, l.podeLiberar])).toEqual([
				// '' e não null: o site de antes faz `cpf.replace` na busca (review da #189)
				['Carla', null, '', '83999998888', false],
			])
			expect(leads[0]?.proximoContato).toBe('CONTATO_PENDENTE')
			expect(contagem.TODOS).toBe(1)
		})
	})
})
