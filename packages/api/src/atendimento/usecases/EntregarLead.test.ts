import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Conversa } from '@atendimento/entities'
import { Canal, EstadoConversa } from '@atendimento/enums'
import type { QualificacaoProps } from '@atendimento/objects'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { ConversaRepository } from '@atendimento/repositories'
import { INSTANCE_REGISTRY as HUB_REGISTRY } from '@hub/registry'
import { LeadsDoGerente } from '@hub/usecases'
import { Lead } from '@lead/entities'
import { EstadoLead, OrigemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { lead } from '@shared/db/drizzle/schema'
import { ADMIN_ID, CORRETOR_ID, eventosDe, semearCorretores, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { sql } from 'drizzle-orm'
import { EntregarLead } from './EntregarLead'

/** Alguém do banco esperando uma trava: a corrida chegou aonde o teste quer. */
const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

const QUALIFICADA: Partial<QualificacaoProps> = {
	rendaCentavos: 280_000,
	carteiraAssinada: true,
	fgts: true,
	restricaoNoNome: false,
	nome: 'Carla Mendes',
	telefone: '83998765432',
	interesse: '2 quartos em Mangabeira',
}

describe('EntregarLead', () => {
	let bed: TestBed
	let usecase: EntregarLead
	let conversas: ConversaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, LEAD_REGISTRY, HUB_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(EntregarLead)
		conversas = bed.resolve<ConversaRepository>(ConversaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
	})

	afterAll(async () => {
		await bed.destroy()
	})

	const conversaCom = async (
		qualificacao: Partial<QualificacaoProps> = QUALIFICADA,
		anuncio: { anuncioId?: string; anuncioTitulo?: string } = {},
	) => {
		const conversa = Conversa.abrir({
			canal: Canal.INSTAGRAM,
			contato: `1784-${crypto.randomUUID()}`,
			...anuncio,
		})
		conversa.qualificar(qualificacao)
		await conversas.save(conversa)
		return conversa.id.value
	}
	const entregar = (conversaId: string) => db.transaction(tx => usecase.execute({ conversaId }, { tx }))
	const leads = () => db.select().from(lead)

	it('cria o lead NOVO na fila, de origem INSTAGRAM, com o anúncio e o resumo, e a conversa vai a ENTREGUE', async () => {
		const conversaId = await conversaCom(QUALIFICADA, { anuncioId: '120210', anuncioTitulo: 'Mangabeira' })

		const { leadId, novo } = await entregar(conversaId)

		const [criado] = await leads()
		expect(novo).toBe(true)
		expect(criado).toMatchObject({
			id: leadId,
			estado: EstadoLead.NOVO,
			clienteId: null,
			nome: 'Carla Mendes',
			telefone: '83998765432',
			origem: OrigemDoLead.INSTAGRAM,
			anuncio: '120210 · Mangabeira',
			campanha: null,
		})
		expect(criado?.observacao).toContain('Renda R$ 2.800')
		const conversa = await conversas.findById(conversaId)
		expect([conversa?.estado, conversa?.leadId]).toEqual([EstadoConversa.ENTREGUE, leadId])
		const [evento] = await eventosDe('entregar_lead')
		expect(evento?.dados).toEqual({ novo: true })
		expect(JSON.stringify(evento)).not.toContain('Carla')
	})

	it('a nota longa que o lead parado já tinha é cortada no fim, e o resumo fica inteiro', async () => {
		const parado = Lead.capturar({ nome: 'Carla', telefone: '83998765432', observacao: 'x'.repeat(480) })
		parado.encerrarSemPossibilidade()
		await bed.resolve<LeadRepository>(LeadRepository).capturar(parado)

		await entregar(await conversaCom())

		const [mesmo] = await leads()
		expect(mesmo?.observacao).toHaveLength(500)
		expect(mesmo?.observacao).toStartWith('Renda R$ 2.800')
		expect(mesmo?.observacao).toEndWith('…')
	})

	it('renda acima do teto vira lead com o aviso no resumo (D-18)', async () => {
		await entregar(await conversaCom({ ...QUALIFICADA, rendaCentavos: 1_500_000 }))
		expect((await leads())[0]?.observacao).toContain('acima do MCMV')
	})

	it('o anúncio longo é cortado no tamanho da coluna', async () => {
		await entregar(
			await conversaCom(QUALIFICADA, { anuncioId: '1'.repeat(30), anuncioTitulo: 'x'.repeat(200) }),
		)
		expect((await leads())[0]?.anuncio).toHaveLength(120)
	})

	it('o WhatsApp que já está na fila é o mesmo lead, e a observação dele fica', async () => {
		const primeira = await entregar(await conversaCom())
		await db.update(lead).set({ observacao: 'anotação do Gerente' })

		const segunda = await entregar(await conversaCom())

		expect(segunda).toEqual({ leadId: primeira.leadId, novo: false })
		expect(await leads()).toHaveLength(1)
		expect((await leads())[0]?.observacao).toBe('anotação do Gerente')
	})

	it('o lead que já estava na fila sem observação ganha o resumo', async () => {
		const primeira = await entregar(await conversaCom())
		await db.update(lead).set({ observacao: null })

		await entregar(await conversaCom())

		const [mesmo] = await leads()
		expect(mesmo?.id).toBe(String(primeira.leadId))
		expect(mesmo?.observacao).toContain('Renda R$ 2.800')
	})

	it('o lead parado como SEM_POSSIBILIDADE volta à fila como NOVO, com o resumo da Duda (D-29)', async () => {
		await semearCorretores()
		const parado = Lead.capturar({ nome: 'Carla', telefone: '83998765432', observacao: 'não atendeu' })
		parado.encerrarSemPossibilidade()
		await bed.resolve<LeadRepository>(LeadRepository).capturar(parado)
		// o corretor que o encerrou tinha triado e era o responsável
		await db.execute(sql`
			update lead set responsavel_id = ${CORRETOR_ID}, triagem = 'NOME_SUJO', triada_por = ${CORRETOR_ID},
				triada_em = now(), triagem_delegada_a = ${CORRETOR_ID}, triagem_delegada_em = now()
			where id = ${parado.id.value}
		`)

		const { leadId, novo } = await entregar(await conversaCom())

		const [mesmo] = await leads()
		expect([leadId, novo]).toEqual([parado.id.value, false])
		expect(mesmo?.estado).toBe(EstadoLead.NOVO)
		// o resumo da Duda na frente, e a nota que o lead já tinha depois
		expect(mesmo?.observacao).toMatch(/^Renda R\$ 2\.800.*Antes: não atendeu$/s)
		expect([mesmo?.responsavelId, mesmo?.triagem, mesmo?.triagemDelegadaA]).toEqual([null, null, null])
		expect((await eventosDe('entregar_lead')).at(-1)?.dados).toEqual({ novo: false, voltouAFila: true })

		// a A02 o mostra para o Gerente distribuir
		const fila = await bed
			.resolve<LeadsDoGerente>(LeadsDoGerente)
			.execute(
				{ atribuicao: 'SEM_CORRETOR' },
				{ usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } },
			)
		expect(fila.leads.map(l => l.id)).toContain(parado.id.value)
	})

	it('o lead do mesmo WhatsApp apagado no meio da rodada (a fusão): vira lead novo, sem erro de FK', async () => {
		const primeiro = await entregar(await conversaCom())
		let liberar = () => {}
		const segurando = new Promise<void>(resolve => {
			liberar = resolve
		})
		const fusao = db.transaction(async tx => {
			await tx.execute(sql`select id from lead where id = ${primeiro.leadId} for update`)
			await segurando
			await tx.execute(sql`update conversa set lead_id = null where lead_id = ${primeiro.leadId}`)
			await tx.execute(sql`delete from lead where id = ${primeiro.leadId}`)
		})
		const rodada = entregar(await conversaCom())

		const esperou = await alguemEsperandoTrava()
		liberar()
		await fusao
		const segunda = await rodada

		expect(esperou).toBe(true)
		expect(segunda.novo).toBe(true)
		expect((await leads()).map(l => l.id)).toEqual([String(segunda.leadId)])
	})

	it('incompleta, fora de QUALIFICANDO ou fora da transação da rodada: recusa, sem lead', async () => {
		const incompleta = await conversaCom({ nome: 'Carla' })
		expect((await erroDe(entregar(incompleta))).code).toBe('QUALIFICACAO_INCOMPLETA')

		const entregue = await conversaCom()
		await entregar(entregue)
		expect((await erroDe(entregar(entregue))).code).toBe('TRANSICAO_INVALIDA')

		const fora = await conversaCom({ ...QUALIFICADA, telefone: '83911112222' })
		expect((await erroDe(usecase.execute({ conversaId: fora }))).code).toBe('ENTREGA_FORA_DA_RODADA')
		expect(await leads()).toHaveLength(1)
	})
})
