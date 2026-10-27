import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { DrizzleUsuarioRepository } from '@equipe/repositories/DrizzleUsuarioRepository'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarConvite,
	criarEmpreendimento,
	criarEvento,
	criarLeadDaCaptura,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	diasAtras,
	OUTRO_CORRETOR,
	semearContaDeAcesso,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { EquipeComCarga } from './EquipeComCarga'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')

describe('hub · A11 equipe', () => {
	let bed: TestBed
	const ler = (input: object = {}) => bed.resolve<EquipeComCarga>(EquipeComCarga).execute(input, gerente)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/** #235: a task 92 tornou WhatsApp contato de todo papel; CRECI e CPF continuam restritos. */
	for (const papel of [Papel.CORRESPONDENTE, Papel.GERENTE, Papel.FINANCEIRO]) {
		it(`preserva o contato ao trocar de corretor para ${papel}, sem expor CRECI ou CPF`, async () => {
			await db
				.update(usuario)
				.set({ creci: '12345-PB', cpf: '52998224725', whatsapp: '83977776666' })
				.where(eq(usuario.id, CORRETOR_ID))
			const usuarios = new DrizzleUsuarioRepository()
			const pessoa = await usuarios.findById(CORRETOR_ID)
			if (!pessoa) throw new Error('Corretor semeado não encontrado')
			pessoa.trocarPapel(papel)
			await usuarios.save(pessoa)

			const linha = (await ler()).pessoas.find(p => p.id === CORRETOR_ID)
			expect(linha).toMatchObject({ papel, whatsapp: '83977776666' })
			expect(linha).not.toHaveProperty('creci')
			expect(linha).not.toHaveProperty('cpf')
			expect((await usuarios.findById(CORRETOR_ID))?.dadosDoCorretor?.creci).toBe('12345-PB')
		})
	}

	/** Um segundo correspondente, para a média de carga ter com quem comparar. */
	async function outroCorrespondente() {
		const id = randomUUID()
		await semearContaDeAcesso(id)
		await db
			.insert(usuario)
			.values({ id, nome: 'Fernanda Melo', email: 'fernanda@dw.com', papel: Papel.CORRESPONDENTE })
		return id
	}

	async function processosDe(correspondenteId: string, quantos: number) {
		const emp = await criarEmpreendimento()
		for (let i = 0; i < quantos; i++) {
			const c = await criarCliente()
			const u = await criarUnidade(emp.id)
			const n = await criarNegociacao({
				clienteId: c.id,
				unidadeId: u.id,
				corretorId: CORRETOR_ID,
				correspondenteId,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			})
			await criarProcesso({ negociacaoId: n.id, abertoPor: correspondenteId, etapa: 'EM_ANALISE' })
		}
	}

	/**
	 * "Última atividade", e não "último acesso": é o último evento da auditoria de que a pessoa é
	 * autora, não o último login (anexo B, P2 N6; decisões da supertask de 29/09, item 8).
	 */
	it('a linha traz papel, carga, última atividade e situação; carteira para corretor, processos para correspondente', async () => {
		await criarCliente({ nome: 'Ana', corretorId: CORRETOR_ID })
		await criarCliente({ nome: 'Bia', corretorId: CORRETOR_ID })
		await processosDe(CORRESPONDENTE_ID, 1)
		await criarEvento({
			acao: 'listar_leads',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			em: diasAtras(0.2, AGORA),
		})

		const { pessoas } = await ler()
		const porNome = Object.fromEntries(pessoas.map(p => [p.nome, p]))

		expect(porNome['Corretor de Teste']).toMatchObject({ papel: 'CORRETOR', carga: 2, situacao: 'ATIVO' })
		expect(porNome['Corretor de Teste']?.ultimaAtividadeEm).toEqual(diasAtras(0.2, AGORA))
		expect(porNome['Correspondente de Teste']).toMatchObject({ papel: 'CORRESPONDENTE', carga: 1 })
		expect(porNome['Admin Geral de Teste']).toMatchObject({
			papel: 'GERENTE',
			carga: null,
			ultimaAtividadeEm: null,
		})
	})

	it('correspondente com carga acima da média dos correspondentes aparece sobrecarregado', async () => {
		const fernanda = await outroCorrespondente()
		await processosDe(CORRESPONDENTE_ID, 3)
		await processosDe(fernanda, 1)

		const { pessoas } = await ler()
		const situacao = Object.fromEntries(pessoas.map(p => [p.nome, p.situacao]))

		expect(situacao['Correspondente de Teste']).toBe('SOBRECARREGADO')
		expect(situacao['Fernanda Melo']).toBe('ATIVO')
	})

	it('convite pendente é uma linha da lista, com a ação de reenviar; aceito não aparece', async () => {
		await criarConvite({
			criadoPor: ADMIN_ID,
			nome: 'Paulo Nunes',
			email: 'paulo.nunes@dwaprova.com.br',
			createdAt: diasAtras(3, AGORA),
		})
		await criarConvite({ criadoPor: ADMIN_ID, nome: 'Já entrou', aceitoEm: diasAtras(1, AGORA) })

		const { pessoas, indicadores } = await ler()
		const paulo = pessoas.find(p => p.nome === 'Paulo Nunes')

		expect(paulo).toMatchObject({
			papel: 'CORRETOR',
			carga: null,
			situacao: 'CONVITE_PENDENTE',
			acoes: ['REENVIAR_CONVITE'],
		})
		expect(indicadores.convitesPendentes).toBe(1)
		expect(indicadores.conviteMaisAntigoEm).toEqual(diasAtras(3, AGORA))
	})

	it('as abas repartem por papel, com os desativados à parte', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, OUTRO_CORRETOR))
		await criarConvite({ criadoPor: ADMIN_ID })

		const tela = await ler()

		expect(tela.contagem).toEqual({
			TODOS: 5,
			CORRETORES: 1,
			CORRESPONDENTES: 1,
			ADMINISTRADORES: 1,
			FINANCEIRO: 0,
			DESATIVADOS: 1,
		})
		expect((await ler({ aba: 'DESATIVADOS' })).pessoas.map(p => p.nome)).toEqual(['Outro Corretor'])
	})

	/**
	 * Review da #184: "Todos" é a contagem da lista sem filtro. O FINANCEIRO (task 68) aparece em
	 * "Todos" e tem que contar lá, como qualquer papel que venha depois (a aba própria vem da task 101).
	 */
	it('"Todos" conta o que a lista sem filtro mostra, FINANCEIRO incluído', async () => {
		const id = randomUUID()
		await semearContaDeAcesso(id)
		await db
			.insert(usuario)
			.values({ id, nome: 'Fábio Financeiro', email: 'fabio@dw.com', papel: Papel.FINANCEIRO })
		await criarConvite({ criadoPor: ADMIN_ID })

		const tela = await ler()

		expect(tela.pessoas.find(p => p.nome === 'Fábio Financeiro')).toMatchObject({ papel: 'FINANCEIRO' })
		expect(tela.contagem.TODOS).toBe(tela.pessoas.length)
	})

	it('a aba Financeiro conta e lista só os Financeiros ativos e os convites de Financeiro', async () => {
		const id = randomUUID()
		await semearContaDeAcesso(id)
		await db
			.insert(usuario)
			.values({ id, nome: 'Fábio Financeiro', email: 'fabio@dw.com', papel: Papel.FINANCEIRO })
		const idDesativado = randomUUID()
		await semearContaDeAcesso(idDesativado)
		await db.insert(usuario).values({
			id: idDesativado,
			nome: 'Fausto Desativado',
			email: 'fausto@dw.com',
			papel: Papel.FINANCEIRO,
			ativo: false,
		})
		await criarConvite({ criadoPor: ADMIN_ID, nome: 'Convite Financeiro', papel: 'FINANCEIRO' })
		await criarConvite({ criadoPor: ADMIN_ID, nome: 'Convite Gerente', papel: 'GERENTE' })

		const tela = await ler({ aba: 'FINANCEIRO' })

		expect(tela.contagem.FINANCEIRO).toBe(1)
		expect(tela.pessoas.map(p => p.nome)).not.toContain('Fausto Desativado')
		expect(tela.pessoas.map(p => p.nome).sort()).toEqual(['Convite Financeiro', 'Fábio Financeiro'])
	})

	it('o convite de Financeiro não aparece na aba de Administradores', async () => {
		await criarConvite({ criadoPor: ADMIN_ID, nome: 'Convite Financeiro', papel: 'FINANCEIRO' })
		await criarConvite({ criadoPor: ADMIN_ID, nome: 'Convite Gerente', papel: 'GERENTE' })

		const tela = await ler({ aba: 'ADMINISTRADORES' })

		expect(tela.pessoas.map(p => p.nome)).not.toContain('Convite Financeiro')
		expect(tela.pessoas.map(p => p.nome)).toContain('Convite Gerente')
	})

	/** Task 59: a API nova pode subir antes da 0048, com a linha do Gerente ainda `DONO`. */
	it('a linha que ainda diz DONO conta e aparece como Gerente, e o convite DONO também', async () => {
		await db.execute(sql`update usuario set papel = 'DONO' where id = ${ADMIN_ID}`)
		await db.execute(sql`
			insert into convite (id, nome, email, papel, token_hash, expira_em, criado_por)
			values (gen_random_uuid(), 'Nova', 'nova@dw.com', 'DONO', ${'d'.repeat(64)}, now() + interval '1 day', ${ADMIN_ID})`)

		const tela = await ler({ aba: 'ADMINISTRADORES' })
		expect(tela.contagem.ADMINISTRADORES).toBe(1)
		expect(
			tela.pessoas
				.filter(p => p.papel === 'GERENTE')
				.map(p => p.nome)
				.sort(),
		).toEqual(expect.arrayContaining(['Nova']))
		expect(tela.pessoas.some(p => p.papel === 'DONO')).toBe(false)
		expect(tela.pessoas.length).toBe(2)
	})

	it('a aba de administradores conta os donos ativos', async () => {
		const tela = await bed.resolve<EquipeComCarga>(EquipeComCarga).execute({}, gerente)
		expect(tela.contagem.ADMINISTRADORES).toBe(1)
	})

	/** Task 25 (decisão de 12/10): "Trocar papel" (`PERMISSOES`) em toda linha ativa, corretor e correspondente inclusive. */
	it('as ações de cada linha saem daqui: redistribuir quem tem carga, trocar papel de todo ativo, reativar desativado', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, OUTRO_CORRETOR))
		// os dois com o que passar adiante: a negociação é do corretor e está com o correspondente
		await processosDe(CORRESPONDENTE_ID, 1)

		const { pessoas } = await ler()
		const acoes = Object.fromEntries(pessoas.map(p => [p.nome, p.acoes]))

		expect(acoes['Corretor de Teste']).toEqual(['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'])
		expect(acoes['Correspondente de Teste']).toEqual(['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'])
		expect(acoes['Admin Geral de Teste']).toEqual(['PERMISSOES', 'DESATIVAR'])
		expect(acoes['Outro Corretor']).toEqual(['REATIVAR'])
	})

	/**
	 * Spec da 26 (review da #256): o "Redistribuir" só aparece com o que mover, pela régua da transferência
	 * (`CarteiraDoCorretor.tamanhos`, `contarAbertosPorCorrespondente`), e não pela `carga` da linha. Sem
	 * nada, o diálogo abria para uma recusa (correspondente) ou um "sucesso" vazio (corretor).
	 */
	it('sem o que passar, sem o "Redistribuir"; a régua é a da transferência, não a carga da linha', async () => {
		const acoesDe = async (nome: string) => (await ler()).pessoas.find(p => p.nome === nome)?.acoes
		expect(await acoesDe('Corretor de Teste')).toEqual(['PERMISSOES', 'DESATIVAR'])
		expect(await acoesDe('Correspondente de Teste')).toEqual(['PERMISSOES', 'DESATIVAR'])

		// a negociação sem processo na Caixa: a carga do correspondente é zero, mas ela passa adiante
		const emp = await criarEmpreendimento()
		const c = await criarCliente({ corretorId: OUTRO_CORRETOR })
		const u = await criarUnidade(emp.id)
		await criarNegociacao({
			clienteId: c.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		const correspondente = (await ler()).pessoas.find(p => p.nome === 'Correspondente de Teste')
		expect(correspondente?.carga).toBe(0)
		expect(correspondente?.acoes).toEqual(['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'])
		// e a do corretor: nenhum cliente dele (a linha diz 0), mas a negociação ativa é carteira
		const corretor = (await ler()).pessoas.find(p => p.nome === 'Corretor de Teste')
		expect(corretor?.carga).toBe(0)
		expect(corretor?.acoes).toEqual(['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'])
	})

	/** Task 118, C-11: a gerente que carrega carteira mostra a carga e oferece o "Redistribuir", como o corretor. */
	it('a gerente com carteira tem carga e as três ações; sem carteira, carga nula e as ações de hoje', async () => {
		const gerenteDe = async () => (await ler()).pessoas.find(p => p.id === ADMIN_ID)
		expect(await gerenteDe()).toMatchObject({ carga: null, acoes: ['PERMISSOES', 'DESATIVAR'] })

		await criarLeadDaCaptura({ responsavelId: ADMIN_ID })
		expect(await gerenteDe()).toMatchObject({ carga: 0, acoes: ['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'] })

		await criarCliente({ corretorId: ADMIN_ID })
		expect(await gerenteDe()).toMatchObject({ carga: 1, acoes: ['REDISTRIBUIR', 'PERMISSOES', 'DESATIVAR'] })
	})

	/** Task 92 (reunião de 08/10): todo papel tem WhatsApp, e a A11 o põe à vista para o Gerente. */
	it('a linha traz o WhatsApp da pessoa; o convite pendente, ainda não', async () => {
		await db.update(usuario).set({ whatsapp: '83977776666' }).where(eq(usuario.id, CORRESPONDENTE_ID))
		await criarConvite({ criadoPor: ADMIN_ID, nome: 'Paulo Nunes', email: 'paulo.nunes@dwaprova.com.br' })

		const { pessoas } = await ler()
		const whatsapp = Object.fromEntries(pessoas.map(p => [p.nome, p.whatsapp]))

		expect(whatsapp['Correspondente de Teste']).toBe('83977776666')
		expect(whatsapp['Corretor de Teste']).toBeNull()
		expect(whatsapp['Paulo Nunes']).toBeNull()
	})
})
