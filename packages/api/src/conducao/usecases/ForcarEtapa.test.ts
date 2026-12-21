import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CONDUCAO } from '@conducao/registry'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { DocumentoRepository } from '@documento/repositories'
import { AprovarDocumento, DevolverDocumento } from '@documento/usecases'
import { FinanceiroRepository } from '@financeiro/repositories'
import { ProcessoCaixa } from '@financiamento/entities'
import { EtapaProcesso } from '@financiamento/enums'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	IniciarFormulario,
	LiberarFormulario,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarAssinadoRecebido,
	RegistrarContratoAssinado,
	RegistrarEnvioACaixa,
	RegistrarRetorno,
	RegistrarSimulacao,
	ResolverPendencia,
} from '@financiamento/usecases'
import { INSTANCE_REGISTRY as HUB } from '@hub/registry'
import { DetalheDaNegociacao, LeadsDoGerente, ProcessoDoCorrespondente } from '@hub/usecases'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { EncerrarSemPossibilidade, RegistrarContato } from '@lead/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, negociacao, notificacao, processoCaixa, unidade, usuario } from '@shared/db/drizzle/schema'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { DocumentoStorage, type MockDocumentoStorage } from '@shared/storage'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	eventosDe,
	OUTRO_CORRETOR,
	semearCliente,
	semearContaDeAcesso,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import {
	anexarAsDuasLevas,
	anexarPrimeiraLeva,
	correspondente,
	corretor,
	documentoChegado,
	gerente,
	PDF_MINIMO,
	prepararFinanciamento,
	simulacaoComPdf,
} from '@test/support/financiamento'
import { eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { rotasInternas } from '../handlers'
import { ForcarEtapa } from './ForcarEtapa'

/** Espera o banco relatar uma sessão bloqueada por outra (o molde do `AceitarLead.corrida.test`). */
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

const financeiroDoHub = { usuario: { id: crypto.randomUUID(), email: 'fin@dw.com', papel: Papel.FINANCEIRO } }
const MOTIVO = 'Processo feito por fora do Hub, com o correspondente da construtora'

/**
 * O "Avançar para…", o "Voltar para…" e o "fazer no lugar" da gerente (pedido da Jhulyenne, 21/12): no Postgres,
 * onde os `CHECK`s do processo conferem cada marco que o forçar preenche ou desfaz.
 */
describe('a gerente avança e volta etapas no lugar do corretor e do correspondente (21/12)', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	beforeEach(async () => {
		env = await prepararFinanciamento('integration', { registries: [CONDUCAO, LEAD, HUB] })
		await db.insert(usuario).values({
			id: ADMIN_ID,
			nome: 'Jhulyenne',
			email: 'gerente@dwimoveisjp.com.br',
			papel: Papel.GERENTE,
		})
	})
	afterEach(() => env.bed.destroy())

	const forcar = (input: Record<string, unknown>, quem = gerente) =>
		env.bed.resolve<ForcarEtapa>(ForcarEtapa).execute(input as never, quem)
	const processos = () => env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository)
	const abrir = (quem = correspondente) =>
		env.bed.resolve<AbrirProcessoCaixa>(AbrirProcessoCaixa).execute({ negociacaoId: env.n.id.value }, quem)
	const avisos = () => db.select().from(notificacao).where(eq(notificacao.tipo, 'ACAO_DA_GERENTE'))

	describe('o processo da Caixa', () => {
		it('avança pulando etapas: marcos com a hora e o id dela, CHECKs de pé, motivo na trilha e aviso aos dois', async () => {
			// só a primeira leva: a segunda foi conferida por fora (decisão do Cauet)
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await db.delete(notificacao)

			const r = await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.DOCUMENTACAO_ENVIADA,
				motivo: `  ${MOTIVO}  `,
				resultadoDoCredito: 'APROVADO_30',
			})

			expect(r).toEqual({
				entidade: 'processo_caixa',
				de: EtapaProcesso.DOCUMENTOS_RECEBIDOS,
				para: EtapaProcesso.DOCUMENTACAO_ENVIADA,
				direcao: 'AVANCAR',
				puladas: [
					EtapaProcesso.ANALISE_CREDITO,
					EtapaProcesso.SIMULACAO,
					EtapaProcesso.AGUARDANDO_ASSINATURA,
				],
				desfeitos: [],
			})
			// relido do Postgres: o save passou pelos CHECKs da etapa, da análise e dos marcos
			const p = await processos().findById(id)
			expect(p?.etapa).toBe(EtapaProcesso.DOCUMENTACAO_ENVIADA)
			expect(p?.credito?.por).toBe(ADMIN_ID)
			expect(p?.marcos.aceite?.por).toBe(ADMIN_ID)

			const [evento] = await eventosDe('forcar_etapa')
			expect(evento?.autorId).toBe(ADMIN_ID)
			expect(evento?.dados).toMatchObject({
				entidade: 'processo_caixa',
				motivo: MOTIVO,
				direcao: 'AVANCAR',
				semSegundaLeva: true,
				resultadoDoCredito: 'APROVADO_30',
				etapa: EtapaProcesso.DOCUMENTACAO_ENVIADA,
			})

			const lidos = await avisos()
			expect(lidos.map(a => a.destinatarioId).sort()).toEqual([CORRETOR_ID, OUTRO_CORRETOR].sort())
			expect(lidos[0]?.titulo).toBe('Jhulyenne avançou uma etapa')
			expect(lidos[0]?.descricao).toContain(MOTIVO)
		})

		it('com as duas levas aprovadas no Hub, o evento não marca a conferência por fora', async () => {
			await anexarAsDuasLevas(env.bed, env.n)
			const { id } = await abrir()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.EM_ANALISE,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_25',
			})
			const [evento] = await eventosDe('forcar_etapa')
			expect(evento?.dados).not.toHaveProperty('semSegundaLeva')
		})

		it('em conformidade abre o financeiro, como o retorno do banco', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.CONFORME, motivo: MOTIVO })
			expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
			expect(
				await env.bed.resolve<FinanceiroRepository>(FinanceiroRepository).daNegociacao(env.n.id.value),
			).not.toBeNull()
		})

		it('volta desfazendo os marcos e o envio, sem apagar a análise nem os arquivos', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.AGUARDANDO_ASSINATURA,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_30',
			})
			// o formulário de verdade, com arquivo: a volta tira o marco, o arquivo fica no bucket
			const { chave } = await env.bed
				.resolve<IniciarFormulario>(IniciarFormulario)
				.execute({ id, contentType: 'application/pdf', tamanhoBytes: PDF_MINIMO.byteLength }, gerente)
			const storage = env.bed.resolve<MockDocumentoStorage>(DocumentoStorage)
			storage.enviados.set(chave, { bytes: PDF_MINIMO, contentType: 'application/pdf' })
			await env.bed.resolve<LiberarFormulario>(LiberarFormulario).execute({ id, chave }, gerente)
			await db.delete(notificacao)

			const r = await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.SIMULACAO,
				motivo: 'Cliente desistiu da simulação',
			})

			expect(r.direcao).toBe('VOLTAR')
			expect(r.desfeitos).toEqual(['ACEITE', 'FORMULARIO'])
			const p = await processos().findById(id)
			expect(p?.marcos).toEqual({ aceite: null, formulario: null, entrevista: null, assinadoRecebido: null })
			expect(p?.credito?.por).toBe(ADMIN_ID)
			expect(storage.enviados.has(chave)).toBe(true)
			const lidos = await avisos()
			expect(lidos[0]?.titulo).toBe('Jhulyenne voltou uma etapa')
		})

		it('a C02 da gerente mostra as puladas como feitas por fora, os destinos do forçar e as ações dela', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.SIMULACAO, motivo: MOTIVO })
			const c02 = () => env.bed.resolve<ProcessoDoCorrespondente>(ProcessoDoCorrespondente)
			// a simulação registrada: o aceite que era do corretor aparece para ela
			await env.bed
				.resolve<RegistrarSimulacao>(RegistrarSimulacao)
				.execute({ id, ...simulacaoComPdf(env.bed, id) }, gerente)

			const lida = await c02().execute({ id }, gerente)
			const etapa = (qual: string) => lida.etapas.find(e => e.etapa === qual)
			expect(etapa(EtapaProcesso.ANALISE_CREDITO)).toMatchObject({ estado: 'feito', porFora: true })
			expect(etapa(EtapaProcesso.DOCUMENTOS_RECEBIDOS)?.porFora).toBeUndefined()
			expect(lida.forcar?.avancar).toContain(EtapaProcesso.CONFORME)
			expect(lida.forcar?.voltar).toEqual([EtapaProcesso.DOCUMENTOS_RECEBIDOS, EtapaProcesso.ANALISE_CREDITO])
			expect(lida.acoes).toContain('REGISTRAR_ACEITE')

			// o correspondente lê a mesma C02 sem as ações nem os destinos da gerente
			const doCorrespondente = await c02().execute({ id }, correspondente)
			expect(doCorrespondente.forcar).toBeUndefined()
			expect(doCorrespondente.acoes).not.toContain('REGISTRAR_ACEITE')
			expect(doCorrespondente.etapas.find(e => e.etapa === EtapaProcesso.ANALISE_CREDITO)?.porFora).toBe(true)
		})

		it('não volta quando isso apagaria a análise de crédito registrada', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await env.bed
				.resolve<RegistrarAnaliseDeCredito>(RegistrarAnaliseDeCredito)
				.execute({ id, resultado: 'APROVADO_30' } as never, correspondente)
			const erro = await erroDe(
				forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.DOCUMENTOS_RECEBIDOS, motivo: MOTIVO }),
			)
			expect(erro.message).toContain('VOLTA_APAGARIA_ANALISE_DE_CREDITO')
			expect(await eventosDe('forcar_etapa')).toHaveLength(0)
		})
	})

	describe('a negociação, que anda com o processo', () => {
		it('ao contrato: abre o processo sem correspondente, leva à conformidade e assina, com a venda e a unidade', async () => {
			await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
			await anexarPrimeiraLeva(env.bed, env.n)

			const r = await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.CONTRATO_ASSINADO,
				motivo: MOTIVO,
			})

			expect(r).toMatchObject({
				de: EtapaNegociacao.INICIADA,
				para: EtapaNegociacao.CONTRATO_ASSINADO,
				direcao: 'AVANCAR',
				puladas: [EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO],
			})
			const n = await env.ns.findById(env.n.id.value)
			expect(n?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
			expect(n?.venda).not.toBeNull()
			const p = await processos().findAtivoDoCliente(CLIENTE_ID)
			expect(p?.etapa).toBe(EtapaProcesso.CONFORME)

			const eventos = await eventosDe('forcar_etapa')
			expect(eventos.map(e => (e.dados as { entidade: string }).entidade).sort()).toEqual([
				'negociacao',
				'processo_caixa',
			])
			// o aviso sai do evento da negociação; o do processo levado junto fica calado
			const lidos = await avisos()
			expect(lidos.filter(a => a.titulo.includes('etapa')).map(a => a.destinatarioId)).toEqual([CORRETOR_ID])
		})

		it('a A06 da gerente oferece só os destinos que o forçar aceita, e marca o feito por fora', async () => {
			const detalhe = () =>
				env.bed.resolve<DetalheDaNegociacao>(DetalheDaNegociacao).execute({ id: env.n.id.value }, gerente)
			expect((await detalhe()).forcar).toEqual({
				avancar: [EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO, EtapaNegociacao.CONTRATO_ASSINADO],
				voltar: [],
			})
			await anexarPrimeiraLeva(env.bed, env.n)
			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
				motivo: MOTIVO,
			})
			const lida = await detalhe()
			// com o processo vivo, a volta ao início não é oferecida
			expect(lida.forcar).toEqual({ avancar: [EtapaNegociacao.CONTRATO_ASSINADO], voltar: [] })
			expect(lida.jornada.find(p => p.passo === 'FINANCIAMENTO')?.detalhe).toContain(
				'feito por fora, registrado pela gerente',
			)
		})

		it('volta do financiamento ao início só sem processo vivo, e do contrato não volta', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			const comProcesso = await erroDe(
				forcar({
					entidade: 'negociacao',
					id: env.n.id.value,
					para: EtapaNegociacao.INICIADA,
					motivo: MOTIVO,
				}),
			)
			expect(comProcesso.message).toContain('VOLTA_COM_PROCESSO_VIVO')

			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.CONFORME, motivo: MOTIVO })
			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.CONTRATO_ASSINADO,
				motivo: MOTIVO,
			})
			const doContrato = await erroDe(
				forcar({
					entidade: 'negociacao',
					id: env.n.id.value,
					para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
					motivo: MOTIVO,
				}),
			)
			expect(doContrato.message).toContain('VOLTA_APAGARIA_VENDA')
		})
	})

	describe('o lead', () => {
		it('a A02 da gerente traz os destinos, a marca do feito por fora e as ações de contato', async () => {
			// um cliente sem negociação viva, para o lead estar na fila da gerente
			const clienteId = await semearCliente(crypto.randomUUID(), '39053344705')
			const lead = Lead.create({ clienteId })
			await env.bed.resolve<LeadRepository>(LeadRepository).save(lead)
			const linha = async () =>
				(await env.bed.resolve<LeadsDoGerente>(LeadsDoGerente).execute({}, gerente)).leads.find(
					l => l.id === lead.id.value,
				)

			expect(await linha()).toMatchObject({
				estado: EstadoLead.NOVO,
				proximoContato: EstadoLead.CONTATO_PENDENTE,
				podeEncerrar: true,
				podeLiberar: false,
				porFora: false,
				forcar: {
					avancar: [EstadoLead.CONTATO_PENDENTE, EstadoLead.CONTATO_REALIZADO, EstadoLead.EM_AVALIACAO],
					voltar: [],
				},
			})
			await forcar({
				entidade: 'lead',
				id: lead.id.value,
				para: EstadoLead.CONTATO_REALIZADO,
				motivo: MOTIVO,
			})
			expect(await linha()).toMatchObject({
				estado: EstadoLead.CONTATO_REALIZADO,
				porFora: true,
				forcar: {
					avancar: [EstadoLead.EM_AVALIACAO],
					voltar: [EstadoLead.NOVO, EstadoLead.CONTATO_PENDENTE],
				},
			})
			// o contato registrado depois tira a marca: a etapa de agora não é mais a do forçar
			await env.bed
				.resolve<RegistrarContato>(RegistrarContato)
				.execute({ id: lead.id.value, estado: EstadoLead.EM_AVALIACAO }, gerente)
			expect((await linha())?.porFora).toBe(false)
		})

		it('avança e volta entre as etapas do atendimento, com o evento e o motivo', async () => {
			const lead = Lead.create({ clienteId: CLIENTE_ID })
			await env.bed.resolve<LeadRepository>(LeadRepository).save(lead)
			const r = await forcar({
				entidade: 'lead',
				id: lead.id.value,
				para: EstadoLead.EM_AVALIACAO,
				motivo: MOTIVO,
			})
			expect(r.puladas).toEqual([EstadoLead.CONTATO_PENDENTE, EstadoLead.CONTATO_REALIZADO])
			const volta = await forcar({
				entidade: 'lead',
				id: lead.id.value,
				para: EstadoLead.NOVO,
				motivo: MOTIVO,
			})
			expect(volta.direcao).toBe('VOLTAR')
			expect(await eventosDe('forcar_etapa')).toHaveLength(2)
		})
	})

	describe('quem pode', () => {
		it('motivo vazio (ou só espaços) é recusado', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			const erro = await erroDe(
				forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.SIMULACAO, motivo: '   ' }),
			)
			expect(erro).toBeInstanceOf(ZodError)
			const longo = await erroDe(
				forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.SIMULACAO, motivo: 'x'.repeat(501) }),
			)
			expect(longo).toBeInstanceOf(ZodError)
		})

		it('o corretor, o correspondente e o Financeiro não forçam etapa', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			for (const quem of [corretor, correspondente, financeiroDoHub]) {
				const erro = await erroDe(
					forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.SIMULACAO, motivo: MOTIVO }, quem),
				)
				expect(erro.message).toContain('NAO_AUTORIZADO')
			}
			expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.DOCUMENTOS_RECEBIDOS)
		})
	})

	describe('fazer no lugar', () => {
		it('a gerente abre o processo sem correspondente e faz cada passo do corretor e do correspondente', async () => {
			await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
			await anexarAsDuasLevas(env.bed, env.n)
			await db.delete(notificacao)

			const { id } = await abrir(gerente)
			await env.bed
				.resolve<RegistrarAnaliseDeCredito>(RegistrarAnaliseDeCredito)
				.execute({ id, resultado: 'APROVADO_30' } as never, gerente)
			await env.bed
				.resolve<RegistrarSimulacao>(RegistrarSimulacao)
				.execute({ id, ...simulacaoComPdf(env.bed, id) }, gerente)
			await env.bed.resolve<RegistrarAceiteDaSimulacao>(RegistrarAceiteDaSimulacao).execute({ id }, gerente)
			const { chave } = await env.bed
				.resolve<IniciarFormulario>(IniciarFormulario)
				.execute({ id, contentType: 'application/pdf', tamanhoBytes: PDF_MINIMO.byteLength }, gerente)
			env.bed.resolve<MockDocumentoStorage>(DocumentoStorage).enviados.set(chave, {
				bytes: PDF_MINIMO,
				contentType: 'application/pdf',
			})
			await env.bed.resolve<LiberarFormulario>(LiberarFormulario).execute({ id, chave }, gerente)
			// o assinado recebido por fora: sem arquivo
			await env.bed.resolve<RegistrarAssinadoRecebido>(RegistrarAssinadoRecebido).execute({ id }, gerente)
			await env.bed
				.resolve<RegistrarEnvioACaixa>(RegistrarEnvioACaixa)
				.execute({ id, protocolo: 'por-fora-1', enviadoEm: new Date(), banco: 'CAIXA' } as never, gerente)
			await env.bed.resolve<AvancarEtapaBancaria>(AvancarEtapaBancaria).execute({ id }, gerente)
			const correcao = await env.bed.resolve<RegistrarRetorno>(RegistrarRetorno).execute(
				{
					id,
					tipo: 'INCONFORMIDADE',
					abrePendencia: true,
					descricao: 'Falta assinatura',
					recebidoEm: new Date(),
				} as never,
				gerente,
			)
			await env.bed
				.resolve<ResolverPendencia>(ResolverPendencia)
				.execute({ id, retornoId: (correcao as { id: string }).id }, gerente)
			await env.bed.resolve<RegistrarRetorno>(RegistrarRetorno).execute(
				{
					id,
					tipo: 'CONFORMIDADE',
					abrePendencia: false,
					descricao: 'Ok',
					recebidoEm: new Date(),
				} as never,
				gerente,
			)
			await env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, gerente)

			expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
			const p = await processos().findById(id)
			expect(p?.marcos.assinadoRecebido?.por).toBe(ADMIN_ID)
			expect(p?.marcos.aceite?.por).toBe(ADMIN_ID)
			// cada passo avisou o corretor do caso que foi a gerente; sem correspondente, ninguém mais
			const lidos = await avisos()
			expect(new Set(lidos.map(a => a.destinatarioId))).toEqual(new Set([CORRETOR_ID]))
			expect(lidos.map(a => a.titulo)).toContain('Jhulyenne registrou o contrato assinado')
			expect(lidos.map(a => a.titulo)).toContain('Jhulyenne abriu o processo de financiamento')
		})

		it('a gerente aprova e devolve documento no lugar do correspondente', async () => {
			const documentos = env.bed.resolve<DocumentoRepository>(DocumentoRepository)
			const um = documentoChegado(CLIENTE_ID, env.n.id.value, TipoDocumento.RG_CPF)
			const outro = documentoChegado(CLIENTE_ID, env.n.id.value, TipoDocumento.FGTS)
			await documentos.save(um)
			await documentos.save(outro)
			await db.delete(notificacao)
			expect(
				(await env.bed.resolve<AprovarDocumento>(AprovarDocumento).execute({ id: um.id.value }, gerente))
					.situacao,
			).toBe(SituacaoDocumento.APROVADO)
			expect(
				(
					await env.bed
						.resolve<DevolverDocumento>(DevolverDocumento)
						.execute({ id: outro.id.value, motivo: 'Ilegível' }, gerente)
				).situacao,
			).toBe(SituacaoDocumento.DEVOLVIDO)
			const lidos = await avisos()
			expect(lidos.map(a => a.titulo)).toContain('Jhulyenne aprovou um documento')
			expect(lidos.map(a => a.destinatarioId)).toContain(OUTRO_CORRETOR)
		})

		it('a gerente registra o contato e encerra o lead no lugar do corretor', async () => {
			const lead = Lead.create({ clienteId: CLIENTE_ID })
			await env.bed.resolve<LeadRepository>(LeadRepository).save(lead)
			const contato = await env.bed
				.resolve<RegistrarContato>(RegistrarContato)
				.execute({ id: lead.id.value, estado: EstadoLead.CONTATO_PENDENTE }, gerente)
			expect(contato.estado).toBe(EstadoLead.CONTATO_PENDENTE)
			const encerrado = await env.bed
				.resolve<EncerrarSemPossibilidade>(EncerrarSemPossibilidade)
				.execute({ id: lead.id.value }, gerente)
			expect(encerrado.estado).toBe(EstadoLead.SEM_POSSIBILIDADE)
		})
	})
	describe('revisão antes da PR', () => {
		it('o avanço da negociação que abre o processo avisa cada um uma vez só, e não também pela abertura', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			await db.delete(notificacao)

			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
				motivo: MOTIVO,
			})

			const lidos = await avisos()
			const porPessoa = (id: string) => lidos.filter(a => a.destinatarioId === id).map(a => a.titulo)
			expect(porPessoa(CORRETOR_ID)).toEqual(['Jhulyenne avançou uma etapa'])
			expect(porPessoa(OUTRO_CORRETOR)).toEqual(['Jhulyenne avançou uma etapa'])
		})

		it('a conformidade forçada que abre o financeiro avisa o Financeiro, como o retorno do banco', async () => {
			const FINANCEIRO_ID = await semearContaDeAcesso('5b6f1c2a-8d3e-4f7a-9b1c-2d3e4f5a6b7c')
			await db.insert(usuario).values({
				id: FINANCEIRO_ID,
				nome: 'Fin',
				email: 'fin@dwimoveisjp.com.br',
				papel: Papel.FINANCEIRO,
			})
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await db.delete(notificacao)

			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.CONFORME, motivo: MOTIVO })

			const financeiro = await env.bed
				.resolve<FinanceiroRepository>(FinanceiroRepository)
				.daNegociacao(env.n.id.value)
			const doFinanceiro = await db
				.select()
				.from(notificacao)
				.where(eq(notificacao.destinatarioId, FINANCEIRO_ID))
			expect(doFinanceiro).toHaveLength(1)
			expect(doFinanceiro[0]).toMatchObject({
				tipo: 'RETORNO_DA_CAIXA',
				titulo: 'Venda pronta para o financeiro',
				entidade: 'financeiro',
				entidadeId: financeiro?.id.value,
			})
		})

		it('a volta ao início confere o processo vivo depois de travar a negociação', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			// o processo anterior encerrado (cancelado): a negociação fica no financiamento, sem processo vivo
			await db
				.update(processoCaixa)
				.set({ etapa: EtapaProcesso.CANCELADO, encerradoEm: new Date() })
				.where(eq(processoCaixa.id, id))

			// a abertura do correspondente em voo: o INSERT feito e a negociação travada, como no `AbrirProcessoCaixa`
			let volta: Promise<unknown> | undefined
			await db.transaction(async tx => {
				await processos().salvar(
					ProcessoCaixa.criar({ negociacaoId: env.n.id.value, abertoPor: OUTRO_CORRETOR }),
					tx,
				)
				await env.ns.findByIdTravada(env.n.id.value, tx)
				volta = forcar({
					entidade: 'negociacao',
					id: env.n.id.value,
					para: EtapaNegociacao.INICIADA,
					motivo: MOTIVO,
				}).catch((erro: unknown) => erro)
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			const resultado = await volta
			expect(String((resultado as Error | undefined)?.message)).toContain('VOLTA_COM_PROCESSO_VIVO')
			expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		})
		it('o contrato sem processo trava o cliente antes da negociação, na ordem da saída de carteira (sem 40P01)', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			// a saída de carteira (`CarteiraDoCorretor.transferir`): o cliente, e depois a negociação
			let contrato: Promise<unknown> | undefined
			const saida = db.transaction(async tx => {
				await tx.update(cliente).set({ updatedAt: new Date() }).where(eq(cliente.id, CLIENTE_ID))
				contrato = forcar({
					entidade: 'negociacao',
					id: env.n.id.value,
					para: EtapaNegociacao.CONTRATO_ASSINADO,
					motivo: MOTIVO,
				}).then(
					() => 'ok',
					(erro: unknown) => String((erro as Error).message),
				)
				expect(await alguemEsperandoTrava()).toBe(true)
				await tx.update(negociacao).set({ updatedAt: new Date() }).where(eq(negociacao.id, env.n.id.value))
			})
			const [daSaida, doContrato] = await Promise.all([
				saida.then(
					() => 'ok',
					(erro: unknown) => String((erro as Error).message),
				),
				(async () => {
					await saida.catch(() => undefined)
					return contrato
				})(),
			])
			expect({ daSaida, doContrato }).toEqual({ daSaida: 'ok', doContrato: 'ok' })
			expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		})

		it('a rota traduz a venda inválida do contrato (unidade de valor 0, que o cadastro aceita) como 422, não 500', async () => {
			const unidadeId = env.n.unidadeId?.value
			if (!unidadeId) throw new Error('a negociação do teste tem unidade')
			await db.update(unidade).set({ valor: '0' }).where(eq(unidade.id, unidadeId))
			await anexarPrimeiraLeva(env.bed, env.n)
			// biome-ignore lint/suspicious/noExplicitAny: token concreto aceito pelo container em runtime
			container.registerInstance(ForcarEtapa as any, env.bed.resolve(ForcarEtapa))
			try {
				const app = new Hono<HonoEnv>()
				app.use('*', async (c, next) => {
					c.set('usuario', gerente.usuario)
					await next()
				})
				rotasInternas(createRouter(app))
				const resposta = await app.request('/forcar-etapa', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						entidade: 'negociacao',
						id: env.n.id.value,
						para: EtapaNegociacao.CONTRATO_ASSINADO,
						motivo: MOTIVO,
					}),
				})
				expect({ status: resposta.status, body: await resposta.json() }).toEqual({
					status: 422,
					body: { error: 'VENDA_INVALIDA' },
				})
			} finally {
				container.clearInstances()
			}
		})
	})
})
