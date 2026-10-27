import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, usuario } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	semearContaDeAcesso,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { ListarPreAprovacoes } from './ListarPreAprovacoes'
import { ObterPreAprovacao } from './ObterPreAprovacao'

const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO_CORRETOR, email: 'o@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }

describe('as leituras da pré-aprovação no Hub (task 29, frente 4)', () => {
	let bed: TestBed
	let listar: ListarPreAprovacoes
	let obter: ObterPreAprovacao
	let n = 0

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, DOCUMENTO_REGISTRY, LEAD_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		listar = bed.resolve(ListarPreAprovacoes)
		obter = bed.resolve(ObterPreAprovacao)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	/** O cliente do app em `EM_ANALISE`, renda formal, com a primeira leva inteira aguardando revisão. */
	const semearEmAnalise = async (corretorId: string | null = CORRETOR_ID, telefone: string | null = null) => {
		await db.insert(cliente).values({
			id: CLIENTE_ID,
			cpf: '52998224725',
			corretorId,
			origem: 'APP',
			rendaTipo: 'FORMAL',
			telefone,
		})
		await bed.resolve<JornadaRepository>(JornadaRepository).save(
			Jornada.restore({
				id: crypto.randomUUID(),
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			}),
		)
		for (const tipo of [
			TipoDocumento.RG_CPF,
			TipoDocumento.CONTRACHEQUE,
			TipoDocumento.CONTRACHEQUE,
			TipoDocumento.COMPROVANTE_RESIDENCIA,
		]) {
			n++
			const d = Documento.criar({
				clienteId: CLIENTE_ID,
				negociacaoId: null,
				tipo,
				origem: OrigemDocumento.APP,
				nomeArquivo: 'a.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 10,
				anexadoPor: null,
				tentativa: n,
			})
			d.confirmarEnvio()
			await bed.resolve<DocumentoRepository>(DocumentoRepository).save(d)
		}
	}

	it('a fila do corretor tem só a carteira dele, com quantos documentos esperam', async () => {
		await semearEmAnalise()
		expect((await listar.execute({}, corretor)).itens).toEqual([
			{
				clienteId: CLIENTE_ID,
				nome: null,
				enviadaEm: expect.any(Date),
				aguardando: 4,
				semCorretor: false,
				leadId: null,
			},
		])
		expect((await listar.execute({}, outro)).itens).toEqual([])
		expect((await listar.execute({}, gerente)).itens).toHaveLength(1)
	})

	/** A conta da fila é a da lista do detalhe (revisar-pr §2, "Contagem que não é a da lista"). */
	it('o "aguardando" da fila conta o conjunto vigente: o comprovante mandado duas vezes conta uma', async () => {
		await semearEmAnalise()
		n++
		const repetido = Documento.criar({
			clienteId: CLIENTE_ID,
			negociacaoId: null,
			tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'b.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 10,
			anexadoPor: null,
			tentativa: n,
		})
		repetido.confirmarEnvio()
		await bed.resolve<DocumentoRepository>(DocumentoRepository).save(repetido)
		const [item] = (await listar.execute({}, corretor)).itens
		const detalhe = await obter.execute({ clienteId: CLIENTE_ID }, corretor)
		expect(item?.aguardando).toBe(4)
		expect(detalhe.documentos.filter(d => d.situacao === 'AGUARDANDO_REVISAO')).toHaveLength(4)
	})

	it('o detalhe mostra o conjunto vigente e o que cada papel pode fazer', async () => {
		await semearEmAnalise()
		const doCorretor = await obter.execute({ clienteId: CLIENTE_ID }, corretor)
		expect(doCorretor.documentos.map(d => d.tipo as string).sort()).toEqual([
			'COMPROVANTE_RESIDENCIA',
			'CONTRACHEQUE',
			'CONTRACHEQUE',
			'RG_CPF',
		])
		expect(doCorretor.enviadaEm).toEqual((await listar.execute({}, corretor)).itens[0]?.enviadaEm ?? null)
		expect(doCorretor).toMatchObject({
			podeRevisar: true,
			podeRecusar: true,
			podeLiberar: false,
			recusa: null,
			semCorretor: false,
		})
		expect(await obter.execute({ clienteId: CLIENTE_ID }, gerente)).toMatchObject({
			podeRevisar: false,
			podeRecusar: true,
		})
	})

	/** Task 119, C-D5: o WhatsApp do cliente em análise vem com o detalhe, para o corretor e para o Gerente. */
	it('o detalhe devolve o telefone do cliente, e nulo quando ele não o informou', async () => {
		await semearEmAnalise(CORRETOR_ID, '83999124477')
		expect(await obter.execute({ clienteId: CLIENTE_ID }, corretor)).toMatchObject({
			telefone: '83999124477',
		})
		expect(await obter.execute({ clienteId: CLIENTE_ID }, gerente)).toMatchObject({ telefone: '83999124477' })
		await db.update(cliente).set({ telefone: null }).where(eq(cliente.id, CLIENTE_ID))
		expect((await obter.execute({ clienteId: CLIENTE_ID }, corretor)).telefone).toBeNull()
	})

	/** A 29-G: o Hub mostra o devolvido na lista (com "Ver"), na vaga dele, até o cliente reenviar. */
	it('o detalhe lista também o devolvido que ainda espera o reenvio, com o motivo', async () => {
		await semearEmAnalise()
		const contracheque = (
			await bed.resolve<DocumentoRepository>(DocumentoRepository).findDoCliente(CLIENTE_ID)
		).find(d => d.tipo === TipoDocumento.CONTRACHEQUE) as Documento
		contracheque.devolver(CORRETOR_ID, 'A foto ficou cortada')
		await bed.resolve<DocumentoRepository>(DocumentoRepository).save(contracheque)
		const lida = await obter.execute({ clienteId: CLIENTE_ID }, corretor)
		expect(lida.documentos).toHaveLength(4)
		expect(lida.documentos.find(d => d.id === contracheque.id.value)).toMatchObject({
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'A foto ficou cortada',
		})
	})

	it('fora da carteira responde como se não existisse', async () => {
		await semearEmAnalise()
		const erro = (await obter.execute({ clienteId: CLIENTE_ID }, outro).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	/**
	 * Revisão do plano, J1 (ruling do coordenador): o cliente do app que entrou sem o link do corretor chega a
	 * `EM_ANALISE` sem ninguém para revisar. Ele aparece só na fila do Gerente, com o lead para "Atribuir corretor" (o
	 * envio do lead da task 63); a R1 não muda: o Gerente não revisa.
	 */
	describe('o cliente sem corretor (J1)', () => {
		it('aparece na fila do Gerente com o lead para atribuir, e na de nenhum corretor', async () => {
			await semearEmAnalise(null)
			const lead = Lead.create({ clienteId: CLIENTE_ID })
			await bed.resolve<LeadRepository>(LeadRepository).save(lead)
			expect((await listar.execute({}, gerente)).itens).toEqual([
				expect.objectContaining({ clienteId: CLIENTE_ID, semCorretor: true, leadId: lead.id.value }),
			])
			expect((await listar.execute({}, corretor)).itens).toEqual([])
			expect((await listar.execute({}, outro)).itens).toEqual([])
		})

		it('o detalhe diz ao Gerente que falta o corretor, e ninguém revisa', async () => {
			await semearEmAnalise(null)
			const lead = Lead.create({ clienteId: CLIENTE_ID })
			await bed.resolve<LeadRepository>(LeadRepository).save(lead)
			expect(await obter.execute({ clienteId: CLIENTE_ID }, gerente)).toMatchObject({
				semCorretor: true,
				leadId: lead.id.value,
				podeRevisar: false,
				podeRecusar: true,
			})
		})

		/** Nota do revisor da #299: o "Atribuir corretor" envia o lead; o encerrado não se envia (task 63). */
		it('o lead encerrado não é o lead para atribuir', async () => {
			await semearEmAnalise(null)
			const lead = Lead.create({ clienteId: CLIENTE_ID })
			await bed.resolve<LeadRepository>(LeadRepository).save(lead)
			await db.execute(sql`update lead set estado = 'SEM_POSSIBILIDADE' where id = ${lead.id.value}`)
			expect((await listar.execute({}, gerente)).itens[0]?.leadId).toBeNull()
			expect((await obter.execute({ clienteId: CLIENTE_ID }, gerente)).leadId).toBeNull()
		})

		/**
		 * Task 118: o `corretor_id` pode ser de uma Gerente (envio a si mesma, D-4). Desde o passo 3 (D-5) ela confere
		 * os clientes dela no modo corretor: a fila e a ficha não pedem "Atribuir corretor"; no modo gerente a ficha fica
		 * só de leitura (`podeRevisar` é do papel CORRETOR), e no modo corretor ela revisa.
		 */
		it('o cliente da carteira da Gerente tem quem confira, e ela revisa no modo corretor', async () => {
			await semearContaDeAcesso(ADMIN_ID)
			await db.insert(usuario).values({
				id: ADMIN_ID,
				nome: 'Gerente de Teste',
				email: 'gerente@dwimoveisjp.com.br',
				papel: Papel.GERENTE,
			})
			await semearEmAnalise(ADMIN_ID)
			const lead = Lead.create({ clienteId: CLIENTE_ID })
			await bed.resolve<LeadRepository>(LeadRepository).save(lead)
			const noModo = { usuario: { ...gerente.usuario, papel: Papel.CORRETOR, papelReal: Papel.GERENTE } }

			expect((await listar.execute({}, gerente)).itens).toEqual([
				expect.objectContaining({ clienteId: CLIENTE_ID, semCorretor: false, leadId: null }),
			])
			expect(await obter.execute({ clienteId: CLIENTE_ID }, gerente)).toMatchObject({
				semCorretor: false,
				leadId: null,
				podeRevisar: false,
				podeRecusar: true,
			})
			expect((await listar.execute({}, noModo)).itens).toEqual([
				expect.objectContaining({ clienteId: CLIENTE_ID, semCorretor: false }),
			])
			expect((await obter.execute({ clienteId: CLIENTE_ID }, noModo)).podeRevisar).toBe(true)
		})

		/** D-5: o mesmo predicado na fila e na ficha, com `ativo` — a Gerente desativada não confere. */
		it('o cliente da Gerente desativada conta como sem corretor na fila e na ficha', async () => {
			await semearContaDeAcesso(ADMIN_ID)
			await db.insert(usuario).values({
				id: ADMIN_ID,
				nome: 'Gerente de Teste',
				email: 'gerente@dwimoveisjp.com.br',
				papel: Papel.GERENTE,
			})
			await semearEmAnalise(ADMIN_ID)
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, ADMIN_ID))
			const outra = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.GERENTE } }

			expect((await listar.execute({}, outra)).itens).toEqual([
				expect.objectContaining({ clienteId: CLIENTE_ID, semCorretor: true }),
			])
			expect((await obter.execute({ clienteId: CLIENTE_ID }, outra)).semCorretor).toBe(true)
		})

		it('com o corretor atribuído, sai da conta do "sem corretor" e o corretor revisa', async () => {
			await semearEmAnalise(null)
			await db.update(cliente).set({ corretorId: CORRETOR_ID }).where(eq(cliente.id, CLIENTE_ID))
			expect((await listar.execute({}, corretor)).itens).toEqual([
				expect.objectContaining({ clienteId: CLIENTE_ID, semCorretor: false }),
			])
			expect((await obter.execute({ clienteId: CLIENTE_ID }, corretor)).podeRevisar).toBe(true)
		})
	})
})
