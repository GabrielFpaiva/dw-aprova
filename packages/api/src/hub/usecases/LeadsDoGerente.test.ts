import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { ResultadoAnaliseCredito } from '@financiamento/enums'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { FILTROS_DE_CREDITO_DO_LEAD, FILTROS_DE_ORIGEM, FILTROS_DE_TRIAGEM } from '@hub/repositories'
import { OrigemDoLead, TriagemDoLead } from '@lead/enums'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { envioDeLead, regraOperacional, usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarEmpreendimento,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarProcessoCompleto,
	criarUnidade,
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq, inArray, sql } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { LeadsDoGerente } from './LeadsDoGerente'

/** Task 53: a fila de leads da imobiliária inteira, que o Gerente vê e não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const AGORA = new Date('2026-09-21T15:00:00-03:00')

type Estado = Parameters<typeof criarLead>[0]['estado']

describe('hub · A02 leads do Gerente', () => {
	let bed: TestBed
	const ler = (input: object = {}, ctx: object = gerente) =>
		bed.resolve<LeadsDoGerente>(LeadsDoGerente).execute(input, ctx as typeof gerente)

	/** Um cliente com lead no estado pedido, parado há `dias` (a espera é desde a última mudança). */
	const lead = async (
		nome: string,
		estado: Estado,
		dias: number,
		{
			corretorId = CORRETOR_ID,
			cpf,
			extra = {},
		}: { corretorId?: string | null; cpf?: string; extra?: object } = {},
	) => {
		const cliente = await criarCliente({ nome, corretorId, ...(cpf ? { cpf } : {}) })
		const em = diasAtras(dias, AGORA)
		return criarLead({ clienteId: cliente.id, estado, createdAt: em, updatedAt: em, ...extra })
	}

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

	it('só o Gerente lê: o corretor e o correspondente recebem NAO_AUTORIZADO (403)', async () => {
		for (const ctx of [corretor, correspondente]) {
			const { error } = await tryCatchAsync(() => ler({}, ctx))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('traz os leads de todos os corretores, com o corretor dono da carteira e o CPF mascarado', async () => {
		await lead('Ana Paula Moreira', 'NOVO', 3, { cpf: '12331812345' })
		await lead('Bruno do Outro', 'CONTATO_REALIZADO', 2, { corretorId: OUTRO_CORRETOR })
		await lead('Sem corretor', 'EM_AVALIACAO', 1, { corretorId: null })

		const { leads } = await ler()

		expect(leads.map(l => [l.cliente, l.corretor])).toEqual([
			['Ana Paula Moreira', 'Corretor de Teste'],
			['Bruno do Outro', 'Outro Corretor'],
			['Sem corretor', null],
		])
		expect(leads[0]?.cpf).toBe('•••.318.•••-••')
		expect(leads[0]?.motivoDoBloqueio).toBeNull()
		expect(leads[0]?.esperandoDesdeEm).toEqual(diasAtras(3, AGORA))
	})

	/**
	 * Alterações de 06/10: o Gerente vê o CPF inteiro para triar, só no diálogo. A lista continua com o
	 * mascarado; o inteiro vem à parte e só enquanto a triagem está aberta, depois dela some do payload.
	 */
	it('traz o CPF inteiro só do lead ainda triável (sem triagem, "limpável" ou "outro")', async () => {
		const cpf = '12331812345'
		const triado = (triagem: string) => ({
			extra: { triagem, triagemDescricao: 'x', triadaPor: ADMIN_ID, triadaEm: AGORA },
		})
		await lead('Sem triagem', 'NOVO', 6, { cpf })
		await lead('Limpavel', 'NOVO', 5, { cpf: '98765432100', ...triado('NOME_LIMPAVEL') })
		await lead('Outro', 'NOVO', 4, { cpf: '11144477735', ...triado('OUTRO') })
		await lead('Limpo', 'NOVO', 3, { cpf: '52998224725', ...triado('NOME_LIMPO') })
		await lead('Sujo', 'NOVO', 2, { cpf: '39053344705', ...triado('NOME_SUJO') })
		await lead('Carta', 'NOVO', 1, { cpf: '16899535009', ...triado('CARTA_COM_OUTRO_CORRESPONDENTE') })
		await criarLeadDaCaptura({ nome: 'Da captura', origem: 'INSTAGRAM' })

		const { leads } = await ler()

		expect(leads.map(l => [l.cliente, l.cpfParaTriar])).toEqual([
			['Sem triagem', '12331812345'],
			['Limpavel', '98765432100'],
			['Outro', '11144477735'],
			['Limpo', null],
			['Sujo', null],
			['Carta', null],
			['Da captura', null],
		])
		expect(leads[0]?.cpf).toBe('•••.318.•••-••')
	})

	/** O Gerente vê de onde o lead veio, como o corretor na B02 (decisão do Gabriel, 30/09). */
	it('traz a origem do "Novo lead", e o lead sem origem vem com null', async () => {
		await lead('Com origem', 'NOVO', 2, { extra: { origem: 'INSTAGRAM' } })
		await lead('Sem origem', 'NOVO', 1)

		const { leads } = await ler()

		expect(leads.map(l => [l.cliente, l.origem])).toEqual([
			['Com origem', 'INSTAGRAM'],
			['Sem origem', null],
		])
	})

	/**
	 * Task 60: o lead da página de captura chega antes do CPF, sem cliente. Entra na fila com o nome que a
	 * pessoa deixou, sem CPF, sem cliente para abrir e sem corretor, até a atribuição (task 63).
	 */
	it('o lead da captura entra na fila com o nome dele, sem CPF, sem cliente e sem corretor', async () => {
		await lead('Com cliente', 'NOVO', 2)
		await criarLeadDaCaptura({
			nome: 'Carla da Captura',
			origem: 'INSTAGRAM',
			createdAt: diasAtras(1, AGORA),
			updatedAt: diasAtras(1, AGORA),
		})

		const { leads, contagem } = await ler()

		expect(leads.map(l => [l.cliente, l.clienteId === null, l.cpf === null, l.corretor, l.origem])).toEqual([
			['Com cliente', false, false, 'Corretor de Teste', null],
			['Carla da Captura', true, true, null, 'INSTAGRAM'],
		])
		expect(contagem.TODOS).toBe(2)
	})

	/**
	 * Task 62: a linha traz a triagem, com quem ela está delegada e o WhatsApp (o do lead da captura, que
	 * não tem cliente, ou o do cliente); a leitura traz os correspondentes ativos, para o "Delegar".
	 */
	it('traz a triagem, a delegação, o WhatsApp e os correspondentes ativos', async () => {
		const triado = await lead('Triado', 'NOVO', 3, {
			extra: { triagem: 'OUTRO', triagemDescricao: 'mora fora', triadaPor: ADMIN_ID, triadaEm: AGORA },
		})
		const cliente = await criarCliente({
			nome: 'Com telefone',
			corretorId: CORRETOR_ID,
			telefone: '83988887777',
		})
		await criarLead({ clienteId: cliente.id, createdAt: diasAtras(2, AGORA), updatedAt: diasAtras(2, AGORA) })
		await criarLeadDaCaptura({
			nome: 'Delegada',
			telefone: '83999990000',
			triagemDelegadaA: CORRESPONDENTE_ID,
			triagemDelegadaEm: AGORA,
			createdAt: diasAtras(1, AGORA),
			updatedAt: diasAtras(1, AGORA),
		})
		// o desativado não recebe delegação: fica fora das opções
		await criarCorrespondente({ nome: 'Correspondente Inativo', ativo: false })

		const { leads, correspondentes } = await ler()

		expect(
			leads.map(l => [
				l.cliente,
				l.triagem,
				l.triagemDescricao,
				l.triagemDelegadaA?.nome ?? null,
				l.telefone,
			]),
		).toEqual([
			['Triado', 'OUTRO', 'mora fora', null, null],
			['Com telefone', null, null, null, '83988887777'],
			['Delegada', null, null, 'Correspondente de Teste', '83999990000'],
		])
		expect(leads[0]?.id).toBe(triado.id)
		expect(correspondentes).toEqual([{ id: CORRESPONDENTE_ID, nome: 'Correspondente de Teste' }])
	})

	/**
	 * Task 75: o lead da captura pode ser vinculado ao cliente do CPF pelo Gerente (`podeVincular`, sem envio
	 * aguardando: o `VincularLeadAoCliente` recusaria), e a linha sugere o cliente com o mesmo WhatsApp.
	 */
	it('o lead da captura oferece o vínculo e sugere o cliente com o mesmo WhatsApp', async () => {
		const mesmo = await criarCliente({ nome: 'Carla Cliente', telefone: '83998765432' })
		await criarLeadDaCaptura({
			nome: 'Carla da Captura',
			telefone: '83998765432',
			createdAt: diasAtras(1, AGORA),
			updatedAt: diasAtras(1, AGORA),
		})
		await criarLeadDaCaptura({
			nome: 'Sem par',
			telefone: '83911112222',
			createdAt: diasAtras(0.5, AGORA),
			updatedAt: diasAtras(0.5, AGORA),
		})
		await lead('Com cliente', 'NOVO', 2)

		const { leads } = await ler()

		expect(leads.map(l => [l.cliente, l.podeVincular, l.mesmoWhatsApp])).toEqual([
			['Com cliente', false, null],
			['Carla da Captura', true, { clienteId: mesmo.id, nome: 'Carla Cliente' }],
			['Sem par', true, null],
		])
	})

	it('a busca pelo nome acha o lead da captura; o filtro por corretor o deixa de fora', async () => {
		await lead('Ana do Hub', 'NOVO', 2)
		await criarLeadDaCaptura({ nome: 'Ana da Captura' })

		expect((await ler({ busca: 'ana da' })).leads.map(l => l.cliente)).toEqual(['Ana da Captura'])
		expect((await ler({ corretor: CORRETOR_ID })).leads.map(l => l.cliente)).toEqual(['Ana do Hub'])
	})

	it('o encerrado e quem já tem negociação viva não estão na fila', async () => {
		await lead('Encerrado', 'SEM_POSSIBILIDADE', 5)
		const comprando = await lead('Já comprando', 'CONTATO_PENDENTE', 5)
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const unidade = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
		await criarNegociacao({ clienteId: comprando.clienteId, unidadeId: unidade.id, corretorId: CORRETOR_ID })
		await lead('Na fila', 'NOVO', 1)

		const { leads, contagem, indicadores } = await ler()

		expect(leads.map(l => l.cliente)).toEqual(['Na fila'])
		expect(contagem.TODOS).toBe(1)
		expect(indicadores.contatoPendente).toBe(0)
	})

	it('os vencendo o prazo vêm primeiro, do mais parado; depois os outros, o mais antigo primeiro', async () => {
		await lead('Novo antigo', 'NOVO', 10)
		await lead('Pendente no prazo', 'CONTATO_PENDENTE', 1)
		await lead('Vencido há 3', 'CONTATO_PENDENTE', 3)
		await lead('Realizado', 'CONTATO_REALIZADO', 4)
		await lead('Vencido há 6', 'CONTATO_PENDENTE', 6)

		const { leads } = await ler()

		expect(leads.map(l => [l.cliente, l.vencendoOPrazo])).toEqual([
			['Vencido há 6', true],
			['Vencido há 3', true],
			['Novo antigo', false],
			['Realizado', false],
			['Pendente no prazo', false],
		])
	})

	it('o prazo é o da G05: com 5 dias salvos, o parado há 4 ainda não vence e o de 6 vence', async () => {
		await db.insert(regraOperacional).values({ leadSemContatoDias: 5 })
		await lead('Parado há 4', 'CONTATO_PENDENTE', 4)
		await lead('Parado há 6', 'CONTATO_PENDENTE', 6)

		const { leads, indicadores, prazoDeContatoDias } = await ler()

		expect(prazoDeContatoDias).toBe(5)
		expect(leads.map(l => [l.cliente, l.vencendoOPrazo])).toEqual([
			['Parado há 6', true],
			['Parado há 4', false],
		])
		expect(indicadores.contatoPendente).toBe(2)
		expect(indicadores.vencendoOPrazo).toBe(1)
	})

	it('a aba filtra a lista, mas a contagem é sempre da fila inteira', async () => {
		await lead('Novo 1', 'NOVO', 1)
		await lead('Novo 2', 'NOVO', 1)
		await lead('Avaliação', 'EM_AVALIACAO', 1)

		const tela = await ler({ estado: 'EM_AVALIACAO' })

		expect(tela.leads.map(l => l.cliente)).toEqual(['Avaliação'])
		expect(tela.contagem).toEqual({
			TODOS: 3,
			NOVO: 2,
			CONTATO_PENDENTE: 0,
			CONTATO_REALIZADO: 0,
			EM_AVALIACAO: 1,
			RECUPERADO: 0,
		})
	})

	it('o filtro por corretor recorta a lista, a contagem e os indicadores', async () => {
		await lead('Do corretor', 'CONTATO_PENDENTE', 4)
		await lead('Do outro 1', 'CONTATO_PENDENTE', 4, { corretorId: OUTRO_CORRETOR })
		await lead('Do outro 2', 'NOVO', 1, { corretorId: OUTRO_CORRETOR })

		const tela = await ler({ corretor: OUTRO_CORRETOR })

		expect(tela.leads.map(l => l.cliente)).toEqual(['Do outro 1', 'Do outro 2'])
		expect(tela.contagem.TODOS).toBe(2)
		expect(tela.indicadores).toMatchObject({ naFila: 2, contatoPendente: 1, vencendoOPrazo: 1 })
	})

	it('as opções do filtro são os corretores ativos, e o inativo que ainda tem lead na fila', async () => {
		await lead('Do outro', 'NOVO', 1, { corretorId: OUTRO_CORRETOR })

		expect((await ler()).corretores).toEqual([
			{ id: CORRETOR_ID, nome: 'Corretor de Teste' },
			{ id: OUTRO_CORRETOR, nome: 'Outro Corretor' },
		])

		// os dois saem da equipe: fica só quem ainda deixou lead na fila
		await db
			.update(usuario)
			.set({ ativo: false })
			.where(inArray(usuario.id, [CORRETOR_ID, OUTRO_CORRETOR]))

		expect((await ler()).corretores).toEqual([{ id: OUTRO_CORRETOR, nome: 'Outro Corretor' }])
	})

	it('a busca acha pelo nome ou pelos dígitos do CPF, e não mexe na contagem', async () => {
		await lead('Ana Paula Moreira', 'NOVO', 1, { cpf: '12331812345' })
		await lead('Bruno Sales', 'NOVO', 1, { cpf: '98765432100' })

		expect((await ler({ busca: 'paula' })).leads.map(l => l.cliente)).toEqual(['Ana Paula Moreira'])
		const porCpf = await ler({ busca: '987.654' })
		expect(porCpf.leads.map(l => l.cliente)).toEqual(['Bruno Sales'])
		expect(porCpf.contagem.TODOS).toBe(2)
	})

	it('indicadores: na fila e novos da semana; contato pendente e vencendo; recuperados no mês', async () => {
		await lead('Novo', 'NOVO', 3)
		await lead('Pendente recente', 'CONTATO_PENDENTE', 1)
		await lead('Pendente parado', 'CONTATO_PENDENTE', 4)
		await lead('Recuperado no mês', 'RECUPERADO', 30, {
			extra: { motivoLiberacao: 'extrato', liberadoPor: CORRETOR_ID, liberadoEm: diasAtras(5, AGORA) },
		})
		await lead('Recuperado antes', 'RECUPERADO', 60, {
			extra: { motivoLiberacao: 'extrato', liberadoPor: CORRETOR_ID, liberadoEm: diasAtras(40, AGORA) },
		})
		await lead('Encerrado', 'SEM_POSSIBILIDADE', 2)

		const { indicadores } = await ler()

		expect(indicadores).toEqual({
			naFila: 5,
			novosNaSemana: 3,
			contatoPendente: 2,
			vencendoOPrazo: 1,
			recuperadosNoMes: 1,
			recuperadosSobreContatados: 67,
		})
	})

	/**
	 * Task 72: a fila se recorta pela triagem (task 62) e pela atribuição (task 63). Os dois são recortes da
	 * fila, como o corretor: a lista, a contagem das abas e os indicadores da fila seguem o filtro — o número
	 * da aba é o que a lista da aba mostra.
	 */
	describe('filtros da triagem e da atribuição (task 72)', () => {
		const MIN = 60 * 1000
		const triado = (triagem: string) => ({
			extra: { triagem, triadaPor: ADMIN_ID, triadaEm: AGORA },
		})
		const enviar = (leadId: string, { enviadaHaMin = 1, recusada = false } = {}) => {
			const enviadaEm = new Date(AGORA.getTime() - enviadaHaMin * MIN)
			return db.insert(envioDeLead).values({
				id: randomUUID(),
				leadId,
				corretorId: OUTRO_CORRETOR,
				enviadoPor: ADMIN_ID,
				enviadaEm,
				expiraEm: new Date(enviadaEm.getTime() + 5 * MIN),
				recusadaEm: recusada ? AGORA : null,
			})
		}

		it('pela triagem gravada: a lista, a contagem das abas e os indicadores da fila', async () => {
			await lead('Sujo novo', 'NOVO', 3, triado('NOME_SUJO'))
			await lead('Sujo pendente', 'CONTATO_PENDENTE', 4, triado('NOME_SUJO'))
			await lead('Limpo', 'NOVO', 2, triado('NOME_LIMPO'))
			await lead('Sem triagem', 'NOVO', 1)

			const tela = await ler({ triagem: 'NOME_SUJO' })

			expect(tela.leads.map(l => l.cliente)).toEqual(['Sujo pendente', 'Sujo novo'])
			expect(tela.contagem).toEqual({
				TODOS: 2,
				NOVO: 1,
				CONTATO_PENDENTE: 1,
				CONTATO_REALIZADO: 0,
				EM_AVALIACAO: 0,
				RECUPERADO: 0,
			})
			expect(tela.indicadores).toMatchObject({ naFila: 2, contatoPendente: 1, vencendoOPrazo: 1 })
		})

		it('"não triado" é quem ainda não tem triagem, delegada ou não; "delegada" é a delegação viva', async () => {
			await lead('Triado', 'NOVO', 4, triado('NOME_LIMPO'))
			await lead('Não triado', 'NOVO', 3)
			await lead('Delegado sem triagem', 'NOVO', 2, {
				extra: { triagemDelegadaA: CORRESPONDENTE_ID, triagemDelegadaEm: AGORA },
			})
			await lead('Delegado já triado', 'NOVO', 1, {
				extra: {
					triagem: 'NOME_LIMPAVEL',
					triadaPor: ADMIN_ID,
					triadaEm: AGORA,
					triagemDelegadaA: CORRESPONDENTE_ID,
					triagemDelegadaEm: AGORA,
				},
			})

			const naoTriados = await ler({ triagem: 'NAO_TRIADO' })
			expect(naoTriados.leads.map(l => l.cliente)).toEqual(['Não triado', 'Delegado sem triagem'])
			expect(naoTriados.contagem.TODOS).toBe(2)

			const delegados = await ler({ triagem: 'DELEGADA' })
			expect(delegados.leads.map(l => l.cliente)).toEqual(['Delegado sem triagem', 'Delegado já triado'])
			expect(delegados.contagem.TODOS).toBe(2)
		})

		it('"sem corretor" é quem espera o Gerente enviar; "aguardando aceite", o envio no prazo', async () => {
			await lead('Com corretor', 'NOVO', 5)
			await lead('Sem corretor', 'NOVO', 4, { corretorId: null })
			const aguardando = await lead('Aguardando', 'NOVO', 3, { corretorId: null })
			await enviar(aguardando.id)
			// expirado e recusado voltaram ao Gerente: estão sem corretor, para enviar de novo
			const expirado = await lead('Expirado', 'NOVO', 2, { corretorId: null })
			await enviar(expirado.id, { enviadaHaMin: 5 })
			const recusado = await lead('Recusado', 'NOVO', 1, { corretorId: null })
			await enviar(recusado.id, { recusada: true })
			await criarLeadDaCaptura({ nome: 'Captura sem corretor' })

			const semCorretor = await ler({ atribuicao: 'SEM_CORRETOR' })
			expect(semCorretor.leads.map(l => l.cliente).sort()).toEqual(
				['Captura sem corretor', 'Expirado', 'Recusado', 'Sem corretor'].sort(),
			)
			expect(semCorretor.contagem.TODOS).toBe(4)

			const aguardandoAceite = await ler({ atribuicao: 'AGUARDANDO_ACEITE' })
			expect(aguardandoAceite.leads.map(l => l.cliente)).toEqual(['Aguardando'])
			expect(aguardandoAceite.contagem).toMatchObject({ TODOS: 1, NOVO: 1 })
			expect(aguardandoAceite.indicadores.naFila).toBe(1)
		})

		it('o redistribuir aguardando aceite (lead com corretor) também é "aguardando aceite"', async () => {
			const comCorretor = await lead('Redistribuindo', 'NOVO', 2)
			await enviar(comCorretor.id)

			expect((await ler({ atribuicao: 'AGUARDANDO_ACEITE' })).leads.map(l => l.cliente)).toEqual([
				'Redistribuindo',
			])
			expect((await ler({ atribuicao: 'SEM_CORRETOR' })).leads).toEqual([])
		})

		it('os filtros somam com o corretor, a aba e a busca', async () => {
			await lead('Ana Suja', 'NOVO', 2, triado('NOME_SUJO'))
			await lead('Bia Suja', 'CONTATO_PENDENTE', 2, triado('NOME_SUJO'))
			await lead('Ana do outro', 'NOVO', 2, { corretorId: OUTRO_CORRETOR, ...triado('NOME_SUJO') })
			await lead('Ana Limpa', 'NOVO', 2, triado('NOME_LIMPO'))

			const tela = await ler({ triagem: 'NOME_SUJO', corretor: CORRETOR_ID, estado: 'NOVO', busca: 'ana' })

			expect(tela.leads.map(l => l.cliente)).toEqual(['Ana Suja'])
			// a aba e a busca só recortam a lista; a contagem segue corretor e triagem
			expect(tela.contagem).toMatchObject({ TODOS: 2, NOVO: 1, CONTATO_PENDENTE: 1 })
		})

		/**
		 * O site e a API sobem em momentos diferentes (lista do review, "site velho × API nova"): um valor de
		 * filtro que esta API não conhece — o de uma versão futura do site — é ignorado, e a fila vem inteira,
		 * em vez de um 400 que derruba a A02.
		 */
		it('o filtro oferece todo resultado da triagem, mais "não triado" e "delegada"', () => {
			expect([...FILTROS_DE_TRIAGEM].sort() as string[]).toEqual(
				[...Object.values(TriagemDoLead), 'NAO_TRIADO', 'DELEGADA'].sort(),
			)
		})

		it('um valor de filtro desconhecido é ignorado, e não recusado', async () => {
			await lead('Qualquer', 'NOVO', 1)

			const tela = await ler({ triagem: 'TRIAGEM_DO_FUTURO', atribuicao: 'OUTRA_COISA' })

			expect(tela.leads.map(l => l.cliente)).toEqual(['Qualquer'])
			expect(tela.contagem.TODOS).toBe(1)
			expect(tela.recorte).toEqual({
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
				ordem: null,
				prazo: null,
			})
		})

		it('a leitura diz o recorte que aplicou: é por ele que o site sabe que a API filtra', async () => {
			expect((await ler({ triagem: 'DELEGADA', atribuicao: 'SEM_CORRETOR' })).recorte).toEqual({
				triagem: 'DELEGADA',
				atribuicao: 'SEM_CORRETOR',
				origem: null,
				credito: null,
				ordem: null,
				prazo: null,
			})
			expect((await ler()).recorte).toEqual({
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
				ordem: null,
				prazo: null,
			})
		})
	})

	describe('o envio ao corretor (task 63)', () => {
		const MIN = 60 * 1000
		const envio = async (
			leadId: string,
			dados: { corretorId?: string; enviadaHaMin?: number; aceita?: boolean; recusada?: boolean } = {},
		) => {
			const enviadaEm = new Date(AGORA.getTime() - (dados.enviadaHaMin ?? 1) * MIN)
			await db.insert(envioDeLead).values({
				id: randomUUID(),
				leadId,
				corretorId: dados.corretorId ?? OUTRO_CORRETOR,
				enviadoPor: ADMIN_ID,
				enviadaEm,
				expiraEm: new Date(enviadaEm.getTime() + 5 * MIN),
				aceitaEm: dados.aceita ? AGORA : null,
				recusadaEm: dados.recusada ? AGORA : null,
			})
		}

		it('cada linha diz o último envio não aceito, pelo relógio da leitura, e se pode enviar', async () => {
			const aguardando = await lead('Aguardando', 'NOVO', 5, { corretorId: null })
			const expirado = await lead('Expirado', 'NOVO', 4, { corretorId: null })
			const recusado = await lead('Recusado', 'NOVO', 3, { corretorId: null })
			const aceito = await lead('Aceito', 'NOVO', 2)
			await lead('Sem envio', 'NOVO', 1, { corretorId: null })
			await envio(aguardando.id, { enviadaHaMin: 4 })
			// o prazo termina exatamente agora: já expirou
			await envio(expirado.id, { enviadaHaMin: 5 })
			await envio(recusado.id, { recusada: true })
			await envio(aceito.id, { corretorId: CORRETOR_ID, aceita: true })

			const { leads } = await ler()

			expect(
				leads.map(l => [l.cliente, l.envio?.situacao ?? null, l.envio?.corretor ?? null, l.podeEnviar]),
			).toEqual([
				['Aguardando', 'AGUARDANDO', 'Outro Corretor', false],
				['Expirado', 'EXPIRADO', 'Outro Corretor', true],
				['Recusado', 'RECUSADO', 'Outro Corretor', true],
				['Aceito', null, null, true],
				['Sem envio', null, null, true],
			])
			expect(leads[0]?.envio?.expiraEm).toEqual(new Date(AGORA.getTime() + MIN))
		})

		/**
		 * Review da #189: o "Rafael recusou" ficava na linha para sempre, mesmo depois de o lead mudar de mãos.
		 * O envio respondido (recusado ou expirado) fica na linha por 24 h depois do fim, e some antes se quem
		 * o recebeu já é o responsável (a carteira dele chegou por outro caminho).
		 */
		it('o recusado ou expirado some depois de 24 h, ou quando quem o recebeu virou o responsável', async () => {
			const HORA = 60 * MIN
			const insere = (leadId: string, corretorId: string, enviadaEm: Date, recusada: boolean) =>
				db.insert(envioDeLead).values({
					id: randomUUID(),
					leadId,
					corretorId,
					enviadoPor: ADMIN_ID,
					enviadaEm,
					expiraEm: new Date(enviadaEm.getTime() + 5 * MIN),
					recusadaEm: recusada ? new Date(enviadaEm.getTime() + MIN) : null,
				})
			const velho = await lead('Recusado ontem', 'NOVO', 5, { corretorId: null })
			await insere(velho.id, OUTRO_CORRETOR, new Date(AGORA.getTime() - 25 * HORA), true)
			const expiradoOntem = await lead('Expirado ontem', 'NOVO', 4, { corretorId: null })
			await insere(expiradoOntem.id, OUTRO_CORRETOR, new Date(AGORA.getTime() - 25 * HORA), false)
			const recente = await lead('Expirado há 23 h', 'NOVO', 3, { corretorId: null })
			await insere(recente.id, OUTRO_CORRETOR, new Date(AGORA.getTime() - 23 * HORA), false)
			const mudou = await lead('Hoje com quem recusou', 'NOVO', 2, { corretorId: CORRETOR_ID })
			await insere(mudou.id, CORRETOR_ID, new Date(AGORA.getTime() - 10 * MIN), true)

			const { leads } = await ler()

			expect(leads.map(l => [l.cliente, l.envio?.situacao ?? null, l.podeEnviar])).toEqual([
				['Recusado ontem', null, true],
				['Expirado ontem', null, true],
				['Expirado há 23 h', 'EXPIRADO', true],
				['Hoje com quem recusou', null, true],
			])
		})

		it('o envio da distribuição esperando o aceite não barra o "Enviar": a gerente tira o lead na hora (review da #439)', async () => {
			const l = await lead('Com a distribuição', 'NOVO', 2, { corretorId: null })
			const enviadaEm = new Date(AGORA.getTime() - MIN)
			await db.insert(envioDeLead).values({
				id: randomUUID(),
				leadId: l.id,
				corretorId: OUTRO_CORRETOR,
				enviadoPor: null,
				enviadaEm,
				expiraEm: new Date(enviadaEm.getTime() + 5 * MIN),
			})

			const [linha] = (await ler()).leads
			expect([linha?.envio?.situacao, linha?.envio?.distribuicao?.tentativa, linha?.podeEnviar]).toEqual([
				'AGUARDANDO',
				1,
				true,
			])
		})

		it('a leitura traz o seu agora, para a tela contar o prazo pelo relógio do servidor', async () => {
			expect((await ler()).agora).toEqual(AGORA)
		})

		it('o último envio é o que vale: o recusado seguido de um aguardando está aguardando', async () => {
			const l = await lead('Dois envios', 'NOVO', 2, { corretorId: null })
			await envio(l.id, { enviadaHaMin: 20, recusada: true, corretorId: CORRETOR_ID })
			await envio(l.id, { enviadaHaMin: 1 })

			const [linha] = (await ler()).leads
			expect([linha?.envio?.situacao, linha?.envio?.corretor, linha?.podeEnviar]).toEqual([
				'AGUARDANDO',
				'Outro Corretor',
				false,
			])
		})

		it('o lead da captura com responsável sai com o corretor, e o filtro e as opções o contam', async () => {
			// antes de desativar: o banco só aceita responsável corretor ativo (review da #189)
			await criarLeadDaCaptura({ nome: 'Carla da Captura', responsavelId: OUTRO_CORRETOR })
			await db
				.update(usuario)
				.set({ ativo: false })
				.where(inArray(usuario.id, [OUTRO_CORRETOR]))

			expect((await ler()).leads.map(l => [l.cliente, l.corretor, l.corretorId])).toEqual([
				['Carla da Captura', 'Outro Corretor', OUTRO_CORRETOR],
			])
			expect((await ler({ corretor: OUTRO_CORRETOR })).leads.map(l => l.cliente)).toEqual([
				'Carla da Captura',
			])
			// inativo, mas com lead na fila: continua nas opções do filtro
			expect((await ler()).corretores.map(c => c.id)).toContain(OUTRO_CORRETOR)
		})

		it('para enviar: os corretores ativos, com o e-mail para a busca', async () => {
			await db
				.update(usuario)
				.set({ ativo: false })
				.where(inArray(usuario.id, [OUTRO_CORRETOR]))

			expect((await ler()).paraEnviar).toEqual([
				{ id: CORRETOR_ID, nome: 'Corretor de Teste', email: 'corretor@dwimoveisjp.com.br' },
			])
		})

		/**
		 * Task 118: a gerente também tem carteira; `voce` é ela, e o "Enviar" traz também as outras gerentes, que aceitam
		 * no modo corretor (pendência `118-envio-a-outra-gerente`, C-3).
		 */
		describe('a gerente com carteira (task 118)', () => {
			const OUTRA_GERENTE = '7d1e5b30-4c92-4a8f-b6d3-0e9f2a1c8b47'

			it('voce é a gerente que pede; paraEnviar são os corretores e a outra gerente ativos, sem ela', async () => {
				// o `auth.users` só existe onde há Supabase (o `semearContasDeAcesso` do suporte faz o mesmo)
				await db.execute(sql`do $$ begin
					if to_regclass('auth.users') is not null then
						insert into auth.users (id) values (${sql.raw(`'${OUTRA_GERENTE}'`)}) on conflict (id) do nothing;
					end if;
				end $$`)
				await db.insert(usuario).values({
					id: OUTRA_GERENTE,
					nome: 'Outra Gerente',
					email: 'outra.gerente@dwimoveisjp.com.br',
					papel: Papel.GERENTE,
				})

				const lidos = await ler()

				expect(lidos.voce).toEqual({
					id: ADMIN_ID,
					nome: 'Admin Geral de Teste',
					email: 'admin@dwimoveisjp.com.br',
				})
				expect(lidos.paraEnviar.map(p => p.id)).toEqual([CORRETOR_ID, OUTRA_GERENTE, OUTRO_CORRETOR])
				const daOutra = {
					usuario: { id: OUTRA_GERENTE, email: 'outra.gerente@dwimoveisjp.com.br', papel: Papel.GERENTE },
				}
				const lidosPelaOutra = await ler({}, daOutra)
				expect(lidosPelaOutra.voce?.id).toBe(OUTRA_GERENTE)
				expect(lidosPelaOutra.paraEnviar.map(p => p.id)).toEqual([ADMIN_ID, CORRETOR_ID, OUTRO_CORRETOR])

				await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, OUTRA_GERENTE))
				expect((await ler()).paraEnviar.map(p => p.id)).not.toContain(OUTRA_GERENTE)
			})

			it('a gerente responsável de um lead da fila aparece nas opções do filtro; sem lead, não', async () => {
				expect((await ler()).corretores.map(c => c.id)).not.toContain(ADMIN_ID)

				await criarLeadDaCaptura({ nome: 'Da gerente', responsavelId: ADMIN_ID })

				expect((await ler()).corretores).toContainEqual({ id: ADMIN_ID, nome: 'Admin Geral de Teste' })
			})
		})
	})
	/**
	 * Task 76 (sobra da 72): o estado completo do envio, a origem e o resultado da análise de crédito
	 * como recorte da fila, e a regra de "o envio que a linha mostra" num lugar só (SQL).
	 */
	describe('filtros do envio, da origem e do crédito (task 76)', () => {
		const MIN = 60 * 1000
		const HORA = 60 * MIN
		const envio = (
			leadId: string,
			dados: {
				corretorId?: string
				enviadaHa?: number
				aceita?: boolean
				recusada?: boolean
			} = {},
		) => {
			const enviadaEm = new Date(AGORA.getTime() - (dados.enviadaHa ?? MIN))
			return db.insert(envioDeLead).values({
				id: randomUUID(),
				leadId,
				corretorId: dados.corretorId ?? OUTRO_CORRETOR,
				enviadoPor: ADMIN_ID,
				enviadaEm,
				expiraEm: new Date(enviadaEm.getTime() + 5 * MIN),
				aceitaEm: dados.aceita ? AGORA : null,
				recusadaEm: dados.recusada ? new Date(enviadaEm.getTime() + MIN) : null,
			})
		}

		/** Task 118 (C-4): os envios esperando o aceite da gerente que lê, o que vence primeiro antes. */
		it('enviosParaVoce: o prazo de cada envio aguardando para ela; o aceito, o recusado e o vencido não', async () => {
			expect((await ler()).enviosParaVoce).toEqual([])
			const tarde = await lead('Tarde', 'NOVO', 6, { corretorId: null })
			await envio(tarde.id, { corretorId: ADMIN_ID, enviadaHa: MIN })
			const cedo = await lead('Cedo', 'NOVO', 5, { corretorId: null })
			await envio(cedo.id, { corretorId: ADMIN_ID, enviadaHa: 3 * MIN })
			const aceito = await lead('Aceito', 'NOVO', 4, { corretorId: null })
			await envio(aceito.id, { corretorId: ADMIN_ID, aceita: true })
			const recusado = await lead('Recusado', 'NOVO', 3, { corretorId: null })
			await envio(recusado.id, { corretorId: ADMIN_ID, recusada: true })
			const vencido = await lead('Vencido', 'NOVO', 2, { corretorId: null })
			await envio(vencido.id, { corretorId: ADMIN_ID, enviadaHa: 10 * MIN })
			const deOutro = await lead('De outro', 'NOVO', 1, { corretorId: null })
			await envio(deOutro.id, { corretorId: OUTRO_CORRETOR })
			// fora da fila: a B02 não o mostra, e o aceite o recusaria
			const foraDaFila = await lead('Fora da fila', 'SEM_POSSIBILIDADE', 1, { corretorId: null })
			await envio(foraDaFila.id, { corretorId: ADMIN_ID })

			expect((await ler()).enviosParaVoce).toEqual([
				new Date(AGORA.getTime() + 2 * MIN),
				new Date(AGORA.getTime() + 4 * MIN),
			])
		})

		it('"aceito", "expirado" e "recusado" são o estado do último envio; o respondido segue a janela de 24 h da linha', async () => {
			const aceito = await lead('Aceito', 'NOVO', 6)
			await envio(aceito.id, { corretorId: CORRETOR_ID, aceita: true })
			const expirado = await lead('Expirado', 'NOVO', 5, { corretorId: null })
			await envio(expirado.id, { enviadaHa: 10 * MIN })
			const recusado = await lead('Recusado', 'NOVO', 4, { corretorId: null })
			await envio(recusado.id, { recusada: true })
			const expiradoOntem = await lead('Expirado ontem', 'NOVO', 3, { corretorId: null })
			await envio(expiradoOntem.id, { enviadaHa: 25 * HORA })
			const recusadoOntem = await lead('Recusado ontem', 'NOVO', 2, { corretorId: null })
			await envio(recusadoOntem.id, { enviadaHa: 25 * HORA, recusada: true })
			const hojeComQuemRecusou = await lead('Hoje com quem recusou', 'NOVO', 1, {
				corretorId: OUTRO_CORRETOR,
			})
			await envio(hojeComQuemRecusou.id, { corretorId: OUTRO_CORRETOR, recusada: true })
			await lead('Sem envio', 'NOVO', 1, { corretorId: null })

			const nomes = async (atribuicao: string) => (await ler({ atribuicao })).leads.map(l => l.cliente)

			expect(await nomes('ACEITO')).toEqual(['Aceito'])
			expect(await nomes('EXPIRADO')).toEqual(['Expirado'])
			// o recusado por quem hoje é o responsável não é mais aviso: a linha o esconde, o filtro também
			expect(await nomes('RECUSADO')).toEqual(['Recusado'])
		})

		it('o filtro e a linha concordam: a leitura filtrada traz o envio que a linha mostra', async () => {
			const expirado = await lead('Expirado', 'NOVO', 2, { corretorId: null })
			await envio(expirado.id, { enviadaHa: 10 * MIN })

			const { leads } = await ler({ atribuicao: 'EXPIRADO' })

			expect(leads.map(l => [l.cliente, l.envio?.situacao])).toEqual([['Expirado', 'EXPIRADO']])
		})

		it('o último envio é o que vale: o expirado seguido de um aguardando não é "expirado"', async () => {
			const l = await lead('Reenviado', 'NOVO', 2, { corretorId: null })
			await envio(l.id, { enviadaHa: 20 * MIN })
			await envio(l.id, { enviadaHa: MIN })

			expect((await ler({ atribuicao: 'EXPIRADO' })).leads).toEqual([])
			expect((await ler({ atribuicao: 'AGUARDANDO_ACEITE' })).leads.map(x => x.cliente)).toEqual([
				'Reenviado',
			])
		})

		it('a contagem das abas e os indicadores seguem o filtro do envio, como a lista', async () => {
			const a = await lead('Expirado novo', 'NOVO', 2, { corretorId: null })
			await envio(a.id, { enviadaHa: 10 * MIN })
			const b = await lead('Expirado pendente', 'CONTATO_PENDENTE', 3, { corretorId: null })
			await envio(b.id, { enviadaHa: 10 * MIN })
			await lead('Sem envio', 'NOVO', 1, { corretorId: null })

			const tela = await ler({ atribuicao: 'EXPIRADO', estado: 'NOVO' })

			expect(tela.leads.map(l => l.cliente)).toEqual(['Expirado novo'])
			expect(tela.contagem).toMatchObject({ TODOS: 2, NOVO: 1, CONTATO_PENDENTE: 1 })
			expect(tela.indicadores.naFila).toBe(2)
		})

		it('pela origem: cada origem do enum, e "sem origem"', async () => {
			await lead('Do Instagram', 'NOVO', 3, { extra: { origem: 'INSTAGRAM' } })
			await lead('Da indicação', 'NOVO', 2, { extra: { origem: 'INDICACAO' } })
			await lead('Sem origem', 'NOVO', 1)
			await criarLeadDaCaptura({ nome: 'Da captura', origem: 'WHATSAPP' })

			const nomes = async (origem: string) => (await ler({ origem })).leads.map(l => l.cliente)

			expect(await nomes('INSTAGRAM')).toEqual(['Do Instagram'])
			expect(await nomes('WHATSAPP')).toEqual(['Da captura'])
			expect(await nomes('SEM_ORIGEM')).toEqual(['Sem origem'])
			const tela = await ler({ origem: 'INDICACAO' })
			expect(tela.contagem.TODOS).toBe(1)
			expect(tela.indicadores.naFila).toBe(1)
		})

		it('o filtro da origem oferece todo valor do enum, mais "sem origem"', () => {
			expect([...FILTROS_DE_ORIGEM].sort() as string[]).toEqual(
				[...Object.values(OrigemDoLead), 'SEM_ORIGEM'].sort(),
			)
		})

		/** O lead em recuperação que já teve a análise de crédito: a negociação acabou (cancelada), o resultado ficou. */
		const comAnalise = async (nome: string, processo: object) => {
			const cenario = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
				cliente: nome,
				negociacao: { etapa: 'CANCELADA', encerradaEm: diasAtras(2, AGORA) },
				processo,
			})
			return criarLead({
				clienteId: cenario.c.id,
				estado: 'NOVO',
				createdAt: diasAtras(3, AGORA),
				updatedAt: diasAtras(3, AGORA),
			})
		}
		const analise = (creditoResultado: string, extra: object = {}) => ({
			creditoResultado,
			creditoEm: diasAtras(10, AGORA),
			creditoPor: CORRESPONDENTE_ID,
			encerradoEm: diasAtras(10, AGORA),
			...extra,
		})

		it('pelo resultado da análise de crédito: o da última análise do cliente', async () => {
			await comAnalise('Recusado', analise('RECUSADO', { etapa: 'CREDITO_NAO_APROVADO' }))
			await comAnalise(
				'Condicionado',
				analise('CONDICIONADO', { etapa: 'CREDITO_NAO_APROVADO', creditoCondicao: 'Entrada de 20%' }),
			)
			await comAnalise('Aprovado 30', analise('APROVADO_30', { etapa: 'ANALISE_CREDITO', encerradoEm: null }))
			await lead('Sem análise', 'NOVO', 1)
			await criarLeadDaCaptura({ nome: 'Captura sem análise' })

			const nomes = async (credito: string) => (await ler({ credito })).leads.map(l => l.cliente)

			expect(await nomes('RECUSADO')).toEqual(['Recusado'])
			expect(await nomes('CONDICIONADO')).toEqual(['Condicionado'])
			expect(await nomes('APROVADO_30')).toEqual(['Aprovado 30'])
			expect(await nomes('APROVADO_25')).toEqual([])
		})

		it('o filtro do crédito oferece todo resultado da análise', () => {
			expect([...FILTROS_DE_CREDITO_DO_LEAD].sort() as string[]).toEqual(
				Object.values(ResultadoAnaliseCredito).sort(),
			)
		})

		it('os filtros novos somam com os de antes, com o corretor e com a busca', async () => {
			const a = await lead('Ana Instagram', 'NOVO', 2, { corretorId: null, extra: { origem: 'INSTAGRAM' } })
			await envio(a.id, { enviadaHa: 10 * MIN })
			const b = await lead('Bia Instagram', 'NOVO', 2, { corretorId: null, extra: { origem: 'INSTAGRAM' } })
			await envio(b.id, { enviadaHa: 10 * MIN })
			const c = await lead('Ana Facebook', 'NOVO', 2, { corretorId: null, extra: { origem: 'FACEBOOK' } })
			await envio(c.id, { enviadaHa: 10 * MIN })

			const tela = await ler({ origem: 'INSTAGRAM', atribuicao: 'EXPIRADO', busca: 'ana' })

			expect(tela.leads.map(l => l.cliente)).toEqual(['Ana Instagram'])
			expect(tela.contagem.TODOS).toBe(2)
		})

		it('valor desconhecido é ignorado, e a leitura diz o recorte aplicado', async () => {
			await lead('Qualquer', 'NOVO', 1)

			const ignorado = await ler({ origem: 'ORIGEM_DO_FUTURO', credito: 'CREDITO_DO_FUTURO' })
			expect(ignorado.leads.map(l => l.cliente)).toEqual(['Qualquer'])
			expect(ignorado.recorte).toEqual({
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
				ordem: null,
				prazo: null,
			})

			const aplicado = await ler({ origem: 'INSTAGRAM', credito: 'RECUSADO', atribuicao: 'ACEITO' })
			expect(aplicado.recorte).toEqual({
				triagem: null,
				atribuicao: 'ACEITO',
				origem: OrigemDoLead.INSTAGRAM,
				credito: ResultadoAnaliseCredito.RECUSADO,
				ordem: null,
				prazo: null,
			})
		})
	})

	/**
	 * Task 95 (reunião de 08/10): o Gerente organiza a fila pelos mais recentes. "Recente" é a entrada do lead
	 * (`created_at`), não a última mudança de estado: um lead antigo que alguém acabou de mexer não é novo. A
	 * ordem não recorta nada: a contagem e os indicadores são os mesmos.
	 */
	describe('ordem da fila (task 95)', () => {
		const semear = async () => {
			await lead('Antigo vencido', 'CONTATO_PENDENTE', 10)
			await lead('Novo de ontem', 'NOVO', 1)
			await lead('Criado há 3, mexido hoje', 'CONTATO_REALIZADO', 0, {
				extra: { createdAt: diasAtras(3, AGORA) },
			})
		}

		it('sem ordem, a de antes: os vencendo o prazo primeiro, depois o mais parado', async () => {
			await semear()

			expect((await ler()).leads.map(l => l.cliente)).toEqual([
				'Antigo vencido',
				'Novo de ontem',
				'Criado há 3, mexido hoje',
			])
		})

		it('"RECENTES": o lead que entrou por último primeiro, sem olhar o prazo nem a última mudança', async () => {
			await semear()

			const recentes = await ler({ ordem: 'RECENTES' })
			expect(recentes.leads.map(l => l.cliente)).toEqual([
				'Novo de ontem',
				'Criado há 3, mexido hoje',
				'Antigo vencido',
			])
			const padrao = await ler()
			expect(recentes.contagem).toEqual(padrao.contagem)
			expect(recentes.indicadores).toEqual(padrao.indicadores)
		})

		it('soma com os filtros e a aba', async () => {
			await semear()
			await lead('Outro novo, de hoje', 'NOVO', 0)

			const tela = await ler({ ordem: 'RECENTES', estado: 'NOVO' })
			expect(tela.leads.map(l => l.cliente)).toEqual(['Outro novo, de hoje', 'Novo de ontem'])
		})

		it('ordem desconhecida é ignorada (fica a de antes), e a leitura diz a ordem que aplicou', async () => {
			await semear()

			const ignorada = await ler({ ordem: 'ORDEM_DO_FUTURO' })
			expect(ignorada.leads.map(l => l.cliente)[0]).toBe('Antigo vencido')
			expect(ignorada.recorte.ordem).toBeNull()
			expect((await ler({ ordem: 'RECENTES' })).recorte.ordem).toBe('RECENTES')
		})

		/**
		 * O botão "Mais recentes / Mais antigos" da A02 (pedido da Jhulyenne, 17/11): o inverso do `RECENTES`,
		 * também pela entrada do lead e sem olhar o prazo.
		 */
		it('"ANTIGOS": o lead que entrou primeiro no topo, sem olhar o prazo nem a última mudança', async () => {
			await semear()

			const antigos = await ler({ ordem: 'ANTIGOS' })
			expect(antigos.leads.map(l => l.cliente)).toEqual([
				'Antigo vencido',
				'Criado há 3, mexido hoje',
				'Novo de ontem',
			])
			expect(antigos.recorte.ordem).toBe('ANTIGOS')
			const padrao = await ler()
			expect(antigos.contagem).toEqual(padrao.contagem)
			expect(antigos.indicadores).toEqual(padrao.indicadores)
		})
	})

	/**
	 * 125-D (D-3, L-5, C-21): a aba "Vencendo o prazo" recorta a lista pelo mesmo fragmento `vencendo` dos
	 * indicadores. É um parâmetro separado (`prazo`), sem `estado`; a contagem e os indicadores não mudam.
	 */
	describe('recorte "vencendo o prazo" (125-D)', () => {
		const semear = async () => {
			await lead('Novo antigo', 'NOVO', 10)
			await lead('Pendente no prazo', 'CONTATO_PENDENTE', 1)
			await lead('Vencido há 3', 'CONTATO_PENDENTE', 3)
			await lead('Realizado', 'CONTATO_REALIZADO', 4)
			await lead('Vencido há 6', 'CONTATO_PENDENTE', 6)
		}
		const nomes = (tela: { leads: { cliente: string }[] }) => tela.leads.map(l => l.cliente)

		it('LeadsDoGerente com prazo=VENCENDO a lista só tem os vencendo e o pagina.total conta só eles', async () => {
			await semear()

			const tela = await ler({ prazo: 'VENCENDO' })

			expect(nomes(tela)).toEqual(['Vencido há 6', 'Vencido há 3'])
			expect(tela.leads.every(l => l.vencendoOPrazo)).toBe(true)
			expect(tela.pagina.total).toBe(2)
			expect((await ler()).pagina.total).toBe(5)
		})

		it('LeadsDoGerente com prazo=VENCENDO a contagem e os indicadores são os de sem prazo', async () => {
			await semear()

			const comPrazo = await ler({ prazo: 'VENCENDO' })
			const semPrazo = await ler()

			expect(comPrazo.contagem).toEqual(semPrazo.contagem)
			expect(comPrazo.indicadores).toEqual(semPrazo.indicadores)
			expect(comPrazo.indicadores.vencendoOPrazo).toBe(2)
		})

		it('LeadsDoGerente com prazo=VENCENDO soma com a busca e com o corretor', async () => {
			await semear()
			await lead('Vencido do outro', 'CONTATO_PENDENTE', 5, { corretorId: OUTRO_CORRETOR })

			expect(nomes(await ler({ prazo: 'VENCENDO', busca: 'há 3' }))).toEqual(['Vencido há 3'])
			const doOutro = await ler({ prazo: 'VENCENDO', corretor: OUTRO_CORRETOR })
			expect(nomes(doOutro)).toEqual(['Vencido do outro'])
			expect(doOutro.pagina.total).toBe(1)
			expect(doOutro.indicadores.vencendoOPrazo).toBe(1)
		})

		it('LeadsDoGerente com prazo e estado juntos vale o prazo, e o estado é ignorado', async () => {
			await semear()

			// com `estado: NOVO` valendo, a lista seria o "Novo antigo" (que não vence) e o `recorte` o diria
			const comEstado = await ler({ prazo: 'VENCENDO', estado: 'NOVO' })
			expect(nomes(comEstado)).toEqual(['Vencido há 6', 'Vencido há 3'])
			expect(comEstado.pagina.total).toBe(2)
			expect(comEstado.recorte.prazo).toBe('VENCENDO')
			// o par: só o `estado`, sem `prazo`, recorta pelo estado como sempre
			expect(nomes(await ler({ estado: 'NOVO' }))).toEqual(['Novo antigo'])
		})

		it('LeadsDoGerente com prazo desconhecido responde 200 sem recorte, com recorte.prazo nulo', async () => {
			await semear()

			const ignorado = await ler({ prazo: 'PRAZO_DO_FUTURO' })

			expect(ignorado.pagina.total).toBe(5)
			expect(ignorado.recorte.prazo).toBeNull()
			expect('prazo' in ignorado.recorte).toBe(true)
			// o par: o prazo conhecido recorta
			expect((await ler({ prazo: 'VENCENDO' })).pagina.total).toBe(2)
		})

		it('LeadsDoGerente com estado fora da lista continua recusado (400), com ou sem prazo', async () => {
			await semear()

			expect(await erroDe(ler({ estado: 'ESTADO_DO_FUTURO' }))).toBeInstanceOf(ZodError)
			expect(await erroDe(ler({ prazo: 'VENCENDO', estado: 'ESTADO_DO_FUTURO' }))).toBeInstanceOf(ZodError)
			// o par: um estado da lista passa
			expect((await ler({ estado: 'NOVO' })).pagina.total).toBe(1)
		})

		it('LeadsDoGerente o recorte devolve as 5 chaves de hoje mais prazo', async () => {
			await semear()
			const CHAVES = ['atribuicao', 'credito', 'ordem', 'origem', 'prazo', 'triagem']

			const semPrazo = (await ler()).recorte
			const comPrazo = (await ler({ prazo: 'VENCENDO', ordem: 'RECENTES', triagem: 'NAO_TRIADO' })).recorte

			// o site decide pela chave (`'prazo' in recorte`): sem prazo ela vem nula, e as 5 de antes ficam
			expect(Object.keys(semPrazo).sort()).toEqual(CHAVES)
			expect(semPrazo).toEqual({
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
				ordem: null,
				prazo: null,
			})
			expect(Object.keys(comPrazo).sort()).toEqual(CHAVES)
			expect(comPrazo).toEqual({
				triagem: 'NAO_TRIADO',
				atribuicao: null,
				origem: null,
				credito: null,
				ordem: 'RECENTES',
				prazo: 'VENCENDO',
			})
		})
	})
})
