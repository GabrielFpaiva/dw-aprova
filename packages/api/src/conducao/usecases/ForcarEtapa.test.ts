import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CONDUCAO } from '@conducao/registry'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { DocumentoRepository } from '@documento/repositories'
import { AprovarDocumento, DevolverDocumento } from '@documento/usecases'
import { INSTANCE_REGISTRY as EQUIPE } from '@equipe/registry'
import { RedistribuirProcessos } from '@equipe/usecases'
import { FinanceiroRepository } from '@financeiro/repositories'
import { destinosDoForcar, ProcessoCaixa } from '@financiamento/entities'
import { Banco, EtapaProcesso } from '@financiamento/enums'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	IniciarFormulario,
	LiberarFormulario,
	RefazerSimulacao,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarAssinadoRecebido,
	RegistrarContratoAssinado,
	RegistrarEnvioACaixa,
	RegistrarProtocoloDoEnvio,
	RegistrarRetorno,
	RegistrarSimulacao,
	ResolverPendencia,
} from '@financiamento/usecases'
import { INSTANCE_REGISTRY as HUB } from '@hub/registry'
import {
	DetalheDaNegociacao,
	DetalheDoPedidoDoTitular,
	DocumentoEmRevisao,
	FilaDeProcessos,
	LeadsDoGerente,
	MinhaDisponibilidade,
	ProcessoDoCorrespondente,
} from '@hub/usecases'
import { destinosDoForcarDoLead, Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { EncerrarSemPossibilidade, RegistrarContato } from '@lead/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	eventoAuditoria,
	negociacao,
	notificacao,
	processoCaixa,
	unidade,
	usuario,
} from '@shared/db/drizzle/schema'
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
	anexarPrimeiraLevaEm,
	anexarSegundaLevaEm,
	comRendaFormal,
	correspondente,
	corretor,
	documentoChegado,
	gerente,
	PDF_MINIMO,
	prepararFinanciamento,
	simulacaoComPdf,
} from '@test/support/financiamento'
import {
	criarEmpreendimento,
	criarEvento,
	criarNegociacao,
	criarPedidoTitular,
	criarProcesso,
	diasAtras,
} from '@test/support/hub'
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

/** A etapa gravada agora, a que a tela mostraria. */
async function etapaGravada(entidade: string, id: string): Promise<string> {
	const consulta =
		entidade === 'lead'
			? sql`select estado::text as etapa from lead where id = ${id}`
			: entidade === 'negociacao'
				? sql`select etapa::text as etapa from negociacao where id = ${id}`
				: sql`select etapa::text as etapa from processo_caixa where id = ${id}`
	const { rows } = await db.execute<{ etapa: string }>(consulta)
	return rows[0]?.etapa ?? ''
}

/** A direção que a tela pediria daqui até lá, pelos destinos que a API oferece. */
function direcaoDe(entidade: string, de: string, para: string): 'AVANCAR' | 'VOLTAR' {
	if (entidade === 'lead')
		return destinosDoForcarDoLead(de as EstadoLead).avancar.includes(para as EstadoLead)
			? 'AVANCAR'
			: 'VOLTAR'
	if (entidade === 'negociacao') {
		const linha = ['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO', 'CONTRATO_ASSINADO']
		return linha.indexOf(para) > linha.indexOf(de) ? 'AVANCAR' : 'VOLTAR'
	}
	return destinosDoForcar(de as EtapaProcesso).avancar.includes(para as EtapaProcesso) ? 'AVANCAR' : 'VOLTAR'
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
		env = await prepararFinanciamento('integration', { registries: [CONDUCAO, LEAD, HUB, EQUIPE] })
		await db.insert(usuario).values({
			id: ADMIN_ID,
			nome: 'Jhulyenne',
			email: 'gerente@dwimoveisjp.com.br',
			papel: Papel.GERENTE,
		})
	})
	afterEach(() => env.bed.destroy())

	/**
	 * O forçar como a tela o manda (revisão da #441): a etapa que ela mostra (`de`, a gravada agora, salvo quando o teste
	 * a dá) e a direção.
	 */
	const forcar = async (input: Record<string, unknown>, quem = gerente) => {
		const de =
			(input.de as string | undefined) ?? (await etapaGravada(input.entidade as string, input.id as string))
		const corpo: Record<string, unknown> = {
			...input,
			de,
			direcao: input.direcao ?? direcaoDe(input.entidade as string, de, input.para as string),
		}
		return env.bed.resolve<ForcarEtapa>(ForcarEtapa).execute(corpo as never, quem)
	}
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
				// sem processo, o contrato abre um sem envio: grava o envio feito por fora, com o protocolo opcional
				pedemEnvio: [EtapaNegociacao.CONTRATO_ASSINADO],
				avisados: ['CORRETOR', 'CORRESPONDENTE'],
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
			expect(lida.forcar).toMatchObject({ avancar: [EtapaNegociacao.CONTRATO_ASSINADO], voltar: [] })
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
						de: EtapaNegociacao.INICIADA,
						direcao: 'AVANCAR',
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
	/**
	 * A revisão da #441 (Gabriel, 22/12). Cada teste reproduz um achado: falha no código de antes e passa com a correção.
	 */
	describe('revisão da #441', () => {
		const resolver = <T>(token: new (...args: never[]) => T) => env.bed.resolve<T>(token as never)
		const lerNotificacoes = () => db.select().from(notificacao)

		it('1 · tela velha: o "Avançar para…" de uma etapa que já passou é 409, e nada se desfaz (processo, lead e negociação)', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.DOCUMENTACAO_ENVIADA,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_30',
			})
			const antes = (await processos().findById(id))?.toProps()

			// a C02 aberta em "Análise de crédito" pede "Avançar para Simulação" com o processo já no envio
			const velha = await erroDe(
				forcar({
					entidade: 'processo_caixa',
					id,
					de: EtapaProcesso.ANALISE_CREDITO,
					direcao: 'AVANCAR',
					para: EtapaProcesso.SIMULACAO,
					motivo: MOTIVO,
				}),
			)
			expect(velha.message).toContain('ETAPA_MUDOU')
			const depois = (await processos().findById(id))?.toProps()
			expect(depois?.etapa).toBe(EtapaProcesso.DOCUMENTACAO_ENVIADA)
			expect([depois?.aceite, depois?.protocolo, depois?.enviadoEm]).toEqual([
				antes?.aceite,
				antes?.protocolo,
				antes?.enviadoEm,
			])
			// a etapa certa com a direção trocada também não passa
			const trocada = await erroDe(
				forcar({
					entidade: 'processo_caixa',
					id,
					direcao: 'AVANCAR',
					para: EtapaProcesso.SIMULACAO,
					motivo: MOTIVO,
				}),
			)
			expect(trocada.message).toContain('ETAPA_DE_DESTINO_INVALIDA')
			expect(await eventosDe('forcar_etapa')).toHaveLength(1)

			const lead = Lead.create({ clienteId: CLIENTE_ID })
			await env.bed.resolve<LeadRepository>(LeadRepository).save(lead)
			await forcar({ entidade: 'lead', id: lead.id.value, para: EstadoLead.EM_AVALIACAO, motivo: MOTIVO })
			const doLead = await erroDe(
				forcar({
					entidade: 'lead',
					id: lead.id.value,
					de: EstadoLead.NOVO,
					direcao: 'AVANCAR',
					para: EstadoLead.CONTATO_REALIZADO,
					motivo: MOTIVO,
				}),
			)
			expect(doLead.message).toContain('ETAPA_MUDOU')
			expect(
				(await env.bed.resolve<LeadRepository>(LeadRepository).findByIdNoEscopo(lead.id.value))?.estado,
			).toBe(EstadoLead.EM_AVALIACAO)

			// a A06 aberta no início, com a negociação já no financiamento
			const daNegociacao = await erroDe(
				forcar({
					entidade: 'negociacao',
					id: env.n.id.value,
					de: EtapaNegociacao.INICIADA,
					direcao: 'AVANCAR',
					para: EtapaNegociacao.CONTRATO_ASSINADO,
					motivo: MOTIVO,
				}),
			)
			expect(daNegociacao.message).toContain('ETAPA_MUDOU')
			expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		})

		it('2 · a inconformidade e a devolução da gerente chegam ao corretor com o aviso próprio; o dela só a quem sobra', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.EM_ANALISE,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_30',
			})
			await db.delete(notificacao)
			await resolver(RegistrarRetorno).execute(
				{
					id,
					tipo: 'INCONFORMIDADE',
					abrePendencia: true,
					descricao: 'Falta a assinatura do cônjuge',
					recebidoEm: new Date(),
				} as never,
				gerente,
			)
			const daInconformidade = await lerNotificacoes()
			const de = (quem: string) => daInconformidade.filter(n => n.destinatarioId === quem)
			// o corretor: o aviso próprio, com o tipo, o texto e o destino de sempre
			expect(de(CORRETOR_ID).map(n => [n.tipo, n.titulo])).toEqual([
				['PENDENCIA_DO_CORRESPONDENTE', 'Não está em conformidade'],
			])
			// o correspondente, que a ação não avisa: o da gerente, dizendo o que ela fez
			expect(de(OUTRO_CORRETOR).map(n => [n.tipo, n.titulo])).toEqual([
				['ACAO_DA_GERENTE', 'Jhulyenne registrou que o processo não está em conformidade'],
			])

			const fgts = documentoChegado(CLIENTE_ID, env.n.id.value, TipoDocumento.FGTS)
			await env.bed.resolve<DocumentoRepository>(DocumentoRepository).save(fgts)
			await db.delete(notificacao)
			await resolver(DevolverDocumento).execute({ id: fgts.id.value, motivo: 'Ilegível' }, gerente)
			const daDevolucao = await lerNotificacoes()
			const doCorretor = daDevolucao.filter(n => n.destinatarioId === CORRETOR_ID)
			expect(doCorretor).toHaveLength(1)
			expect(doCorretor[0]).toMatchObject({
				tipo: 'PENDENCIA_DO_CORRESPONDENTE',
				titulo: 'Correção de documento solicitada',
			})
			expect(doCorretor[0]?.descricao).toContain('Ilegível')
			expect(daDevolucao.filter(n => n.destinatarioId === OUTRO_CORRETOR).map(n => n.tipo)).toEqual([
				'ACAO_DA_GERENTE',
			])
		})

		it('3 · venda sem correspondente pelo caminho normal: a gerente revê os documentos pela C03, vai ao contrato e depois atribui um correspondente', async () => {
			await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
			await env.bed.resolve<ClienteRepository>(ClienteRepository).save(comRendaFormal(CLIENTE_ID))
			const documentos = env.bed.resolve<DocumentoRepository>(DocumentoRepository)
			// as duas levas chegaram do corretor, por revisar
			await anexarPrimeiraLevaEm(documentos, CLIENTE_ID, env.n.id.value, { aprovada: false })
			await anexarSegundaLevaEm(documentos, CLIENTE_ID, env.n.id.value, { aprovada: false })
			const { id } = await abrir(gerente)

			// com documento por revisar, a análise recusa: a gerente revê pela tela
			const cedo = await erroDe(
				resolver(RegistrarAnaliseDeCredito).execute({ id, resultado: 'APROVADO_30' } as never, gerente),
			)
			expect(cedo.message).toContain('DOCUMENTOS_NAO_APROVADOS')
			const c02 = await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)
			expect(c02.documentos.length).toBeGreaterThanOrEqual(8)
			for (const d of c02.documentos) {
				// a C03 abre pela leitura dela (antes: só o correspondente, NAO_AUTORIZADO para a gerente)
				const lido = await resolver(DocumentoEmRevisao).execute({ id: d.id }, gerente)
				expect(lido.processoId).toBe(id)
				await resolver(AprovarDocumento).execute({ id: d.id }, gerente)
			}
			expect(c02.correspondente).toBeNull()
			// sem correspondente, o forçar avisa só o corretor, e a tela diz só ele
			expect(c02.forcar?.avisados).toEqual(['CORRETOR'])

			await resolver(RegistrarAnaliseDeCredito).execute({ id, resultado: 'APROVADO_30' } as never, gerente)
			await resolver(RegistrarSimulacao).execute({ id, ...simulacaoComPdf(env.bed, id) }, gerente)
			await resolver(RegistrarAceiteDaSimulacao).execute({ id }, gerente)
			const { chave } = await resolver(IniciarFormulario).execute(
				{ id, contentType: 'application/pdf', tamanhoBytes: PDF_MINIMO.byteLength },
				gerente,
			)
			env.bed.resolve<MockDocumentoStorage>(DocumentoStorage).enviados.set(chave, {
				bytes: PDF_MINIMO,
				contentType: 'application/pdf',
			})
			await resolver(LiberarFormulario).execute({ id, chave }, gerente)
			await resolver(RegistrarAssinadoRecebido).execute({ id }, gerente)
			await resolver(RegistrarEnvioACaixa).execute(
				{ id, protocolo: 'CX-1', enviadoEm: new Date(), banco: 'CAIXA' } as never,
				gerente,
			)
			await resolver(AvancarEtapaBancaria).execute({ id }, gerente)
			await resolver(RegistrarRetorno).execute(
				{ id, tipo: 'CONFORMIDADE', abrePendencia: false, descricao: 'Ok', recebidoEm: new Date() } as never,
				gerente,
			)
			await resolver(RegistrarContratoAssinado).execute({ id }, gerente)
			expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
			expect(await eventosDe('forcar_etapa')).toHaveLength(0)
		})

		it('3 · o processo sem origem ganha correspondente pela redistribuição da lista, e a C02 o mostra', async () => {
			await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir(gerente)
			const antes = await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)
			expect(antes.correspondente).toBeNull()
			expect(antes.correspondentes?.map(c => c.id)).toContain(OUTRO_CORRETOR)

			await resolver(RedistribuirProcessos).execute(
				{ processoIds: [env.n.id.value], destinoId: OUTRO_CORRETOR } as never,
				gerente,
			)
			const depois = await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)
			expect(depois.correspondente?.id).toBe(OUTRO_CORRETOR)
			expect(depois.forcar?.avisados).toEqual(['CORRETOR', 'CORRESPONDENTE'])
			// e o correspondente passa a ler a C02 dele
			expect((await resolver(ProcessoDoCorrespondente).execute({ id }, correspondente)).processo.id).toBe(id)
		})

		it('4 · com correção aberta, sair de "Não está em conformidade" é recusado; marcada a correção, muda', async () => {
			await anexarAsDuasLevas(env.bed, env.n)
			const { id } = await abrir()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.EM_ANALISE,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_30',
			})
			const correcao = await resolver(RegistrarRetorno).execute(
				{
					id,
					tipo: 'INCONFORMIDADE',
					abrePendencia: true,
					descricao: 'Falta',
					recebidoEm: new Date(),
				} as never,
				correspondente,
			)
			for (const para of [EtapaProcesso.EM_ANALISE, EtapaProcesso.SIMULACAO]) {
				const erro = await erroDe(forcar({ entidade: 'processo_caixa', id, para, motivo: MOTIVO }))
				expect(erro.message).toContain('CORRECAO_EM_ABERTO')
			}
			expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.INCONFORME)
			await resolver(ResolverPendencia).execute({ id, retornoId: (correcao as { id: string }).id }, gerente)
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.EM_ANALISE, motivo: MOTIVO })
			expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.EM_ANALISE)
		})

		/**
		 * Item 5, pela decisão do Gabriel (22/12): no envio forçado nada é exigido. A data é a de agora, gravada sozinha; o
		 * protocolo é opcional e se completa depois; o banco, que não se pede, é a Caixa (segunda revisão da #441).
		 */
		it('5 · o avanço até o envio grava a data de agora sem pedir nada, e o protocolo se completa depois', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			const c02 = await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)
			expect(c02.forcar?.pedemEnvio).toEqual([
				EtapaProcesso.DOCUMENTACAO_ENVIADA,
				EtapaProcesso.EM_ANALISE,
				EtapaProcesso.CONFORME,
			])
			const antes = Date.now()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.EM_ANALISE,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_30',
			})
			const gravado = (await processos().findById(id))?.toProps()
			expect(gravado?.enviadoEm?.getTime()).toBeGreaterThanOrEqual(antes - 1000)
			expect([gravado?.protocolo, gravado?.banco]).toEqual([null, Banco.CAIXA])
			const [evento] = await eventosDe('forcar_etapa')
			expect(evento?.dados).toMatchObject({ envioPorFora: true })
			expect(evento?.dados).not.toHaveProperty('protocolo')

			// a C02 mostra o envio sem protocolo e oferece completar, ao correspondente e à gerente
			const lida = await resolver(ProcessoDoCorrespondente).execute({ id }, correspondente)
			expect(lida.complemento.envio).toMatchObject({ protocolo: null, banco: Banco.CAIXA })
			expect(lida.complemento.envio.enviadoEm).not.toBeNull()
			expect(lida.acoes).toContain('REGISTRAR_PROTOCOLO')
			expect((await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)).forcar?.pedemEnvio).toEqual(
				[],
			)

			await resolver(RegistrarProtocoloDoEnvio).execute({ id, protocolo: ' CX-2026-0441 ' }, correspondente)
			const completo = await resolver(ProcessoDoCorrespondente).execute({ id }, correspondente)
			expect(completo.complemento.envio.protocolo).toBe('CX-2026-0441')
			expect(completo.acoes).not.toContain('REGISTRAR_PROTOCOLO')
			// sem a etapa: completar o protocolo não é chegar a uma (segunda revisão da #441)
			expect((await eventosDe('registrar_protocolo_do_envio')).map(e => e.dados)).toEqual([
				{ protocolo: 'CX-2026-0441' },
			])
			// uma vez só: o protocolo gravado não se reescreve
			const deNovo = await erroDe(
				resolver(RegistrarProtocoloDoEnvio).execute({ id, protocolo: 'CX-OUTRO' }, gerente),
			)
			expect(deNovo.message).toContain('MARCO_JA_REGISTRADO')
		})

		it('5 · pela negociação até o contrato: sem nada informado grava a data; com protocolo, grava ele; e completa depois', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const a06 = await resolver(DetalheDaNegociacao).execute({ id: env.n.id.value }, gerente)
			expect(a06.forcar.pedemEnvio).toEqual([EtapaNegociacao.CONTRATO_ASSINADO])
			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.CONTRATO_ASSINADO,
				motivo: MOTIVO,
			})
			expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
			const p = await processos().findAtivoDoCliente(CLIENTE_ID)
			expect(p?.etapa).toBe(EtapaProcesso.CONFORME)
			expect(p?.toProps().enviadoEm).not.toBeNull()
			expect([p?.protocolo, p?.banco]).toEqual([null, Banco.CAIXA])
			// a conformidade forçada também deixa completar o protocolo
			const id = p?.id.value as string
			expect((await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)).acoes).toContain(
				'REGISTRAR_PROTOCOLO',
			)
			await resolver(RegistrarProtocoloDoEnvio).execute({ id, protocolo: 'CX-CONTRATO-1' }, gerente)
			expect((await processos().findById(id))?.protocolo).toBe('CX-CONTRATO-1')
		})

		it('5 · pela negociação até o contrato, com o protocolo informado no diálogo', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.CONTRATO_ASSINADO,
				motivo: MOTIVO,
				protocolo: '  CX-NEG-7  ',
			})
			const p = await processos().findAtivoDoCliente(CLIENTE_ID)
			expect([p?.etapa, p?.protocolo, p?.banco]).toEqual([EtapaProcesso.CONFORME, 'CX-NEG-7', Banco.CAIXA])
			const doProcesso = (await eventosDe('forcar_etapa')).find(
				e => (e.dados as { entidade: string }).entidade === 'processo_caixa',
			)
			expect(doProcesso?.dados).toMatchObject({ envioPorFora: true, protocolo: 'CX-NEG-7' })
		})

		it('6 · voltar à simulação pede simulação nova antes do aceite, como o "Refazer simulação"', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await resolver(RegistrarAnaliseDeCredito).execute(
				{ id, resultado: 'APROVADO_30' } as never,
				correspondente,
			)
			await resolver(RegistrarSimulacao).execute({ id, ...simulacaoComPdf(env.bed, id) }, correspondente)
			await resolver(RegistrarAceiteDaSimulacao).execute({ id }, corretor)
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.SIMULACAO, motivo: MOTIVO })

			const antiga = await erroDe(resolver(RegistrarAceiteDaSimulacao).execute({ id }, corretor))
			expect(antiga.message).toContain('SIMULACAO_NAO_REFEITA')
			await resolver(RegistrarSimulacao).execute({ id, ...simulacaoComPdf(env.bed, id) }, correspondente)
			await resolver(RegistrarAceiteDaSimulacao).execute({ id }, corretor)
			expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.AGUARDANDO_ASSINATURA)
		})

		it('7 · o lead diz quem o forçar avisa: o corretor do cliente, e ninguém quando ele está inativo', async () => {
			// um cliente sem negociação viva, para o lead estar na fila da gerente
			const clienteId = await semearCliente(crypto.randomUUID(), '86288366757')
			await db.update(cliente).set({ corretorId: CORRETOR_ID }).where(eq(cliente.id, clienteId))
			const lead = Lead.create({ clienteId })
			await env.bed.resolve<LeadRepository>(LeadRepository).save(lead)
			const avisados = async () =>
				(await resolver(LeadsDoGerente).execute({}, gerente)).leads.find(l => l.id === lead.id.value)?.forcar
					.avisados
			expect(await avisados()).toEqual(['CORRETOR'])
			// o corretor inativo não recebe aviso: a tela não diz que ele foi avisado
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			expect(await avisados()).toEqual([])
		})

		it('8 · a marca "feito por fora" da jornada sai com a volta, e não passa de outra negociação do cliente', async () => {
			const detalhe = () => resolver(DetalheDaNegociacao).execute({ id: env.n.id.value }, gerente)
			const doFinanciamento = async () =>
				(await detalhe()).jornada.find(p => p.passo === 'FINANCIAMENTO')?.detalhe
			const cancelarOProcesso = () =>
				db
					.update(processoCaixa)
					.set({ etapa: EtapaProcesso.CANCELADO, encerradoEm: new Date() })
					.where(eq(processoCaixa.negociacaoId, env.n.id.value))
			// o forçar de outra negociação do mesmo cliente (uma antiga, por exemplo)
			await db.insert(eventoAuditoria).values({
				id: crypto.randomUUID(),
				acao: 'forcar_etapa',
				autorTipo: 'USUARIO',
				autorId: ADMIN_ID,
				entidade: 'negociacao',
				entidadeId: crypto.randomUUID(),
				clienteId: CLIENTE_ID,
				dados: {
					entidade: 'negociacao',
					de: 'INICIADA',
					para: 'CONTRATO_ASSINADO',
					direcao: 'AVANCAR',
					puladas: ['FINANCIAMENTO_EM_ANDAMENTO'],
					desfeitos: [],
					motivo: MOTIVO,
				},
			})
			// esta chegou ao financiamento pelo caminho normal: nada dela foi feito por fora
			await anexarPrimeiraLeva(env.bed, env.n)
			await abrir()
			expect(await doFinanciamento()).not.toContain('feito por fora')

			await cancelarOProcesso()
			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.INICIADA,
				motivo: MOTIVO,
			})
			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
				motivo: MOTIVO,
			})
			expect(await doFinanciamento()).toContain('feito por fora, registrado pela gerente')
			// o processo encerrado e a volta ao início: a marca sai
			await cancelarOProcesso()
			await forcar({
				entidade: 'negociacao',
				id: env.n.id.value,
				para: EtapaNegociacao.INICIADA,
				motivo: MOTIVO,
			})
			expect(await doFinanciamento()).not.toContain('feito por fora')
		})
	})

	describe('segunda revisão da #441', () => {
		const resolver = <T>(token: new (...args: never[]) => T) => env.bed.resolve<T>(token as never)
		/** O processo em "Não está em conformidade", com a correção passada ao corretor ainda aberta. */
		const comCorrecaoAberta = async () => {
			await anexarAsDuasLevas(env.bed, env.n)
			const { id } = await abrir()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.EM_ANALISE,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_30',
			})
			const correcao = (await resolver(RegistrarRetorno).execute(
				{
					id,
					tipo: 'INCONFORMIDADE',
					abrePendencia: true,
					descricao: 'Falta',
					recebidoEm: new Date(),
				} as never,
				correspondente,
			)) as unknown as { id: string }
			return { id, retornoId: correcao.id }
		}

		it('P2-1 · com a correção aberta, a C02 da gerente não oferece destino, diz por quê e tem o "Corrigido"', async () => {
			const { id } = await comCorrecaoAberta()
			const c02 = await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)
			expect(c02.forcar).toMatchObject({ avancar: [], voltar: [], bloqueio: 'CORRECAO_EM_ABERTO' })
			expect(c02.acoes).toContain('MARCAR_CORRIGIDO')
			// o correspondente não marca no lugar do corretor por aqui
			const doCorrespondente = await resolver(ProcessoDoCorrespondente).execute({ id }, correspondente)
			expect(doCorrespondente.acoes).not.toContain('MARCAR_CORRIGIDO')

			// o "Corrigido" é a rota do corretor, que aceita a gerente; depois dele, os destinos voltam
			const retornoId = c02.retornos.find(r => r.abrePendencia && !r.resolvidoEm)?.id as string
			await resolver(ResolverPendencia).execute({ id, retornoId }, gerente)
			const depois = await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)
			expect(depois.forcar?.avancar).toContain(EtapaProcesso.CONFORME)
			expect(depois.forcar?.voltar).toContain(EtapaProcesso.EM_ANALISE)
			expect(depois.forcar).not.toHaveProperty('bloqueio')
			expect(depois.acoes).not.toContain('MARCAR_CORRIGIDO')
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.CONFORME, motivo: MOTIVO })
			expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
		})

		it('P2-1 · na A06, o contrato sai do "Avançar para…" com a correção aberta, e volta depois do "Corrigido"', async () => {
			const { id, retornoId } = await comCorrecaoAberta()
			const a06 = () => resolver(DetalheDaNegociacao).execute({ id: env.n.id.value }, gerente)
			const antes = await a06()
			expect(antes.forcar.avancar).not.toContain(EtapaNegociacao.CONTRATO_ASSINADO)
			expect(antes.forcar.bloqueio).toBe('CORRECAO_EM_ABERTO')
			// o que a A06 escondeu é o que a API recusaria
			const recusa = await erroDe(
				forcar({
					entidade: 'negociacao',
					id: env.n.id.value,
					para: EtapaNegociacao.CONTRATO_ASSINADO,
					motivo: MOTIVO,
				}),
			)
			expect(recusa.message).toContain('CORRECAO_EM_ABERTO')

			await resolver(ResolverPendencia).execute({ id, retornoId }, gerente)
			const depois = await a06()
			expect(depois.forcar.avancar).toContain(EtapaNegociacao.CONTRATO_ASSINADO)
			expect(depois.forcar).not.toHaveProperty('bloqueio')
		})

		/**
		 * P2-3: o processo em conformidade há 40 dias. Completar o protocolo (e registrar o contrato) não é chegar à
		 * conformidade de novo: os "conformes no mês" da A07 e os "concluídos no mês" da C06 ficam em zero.
		 */
		it('P2-3 · completar o protocolo e registrar o contrato não contam a conformidade de novo no mês', async () => {
			// a trilha é só de inserção: o processo chega à conformidade por fora há 40 dias, com o evento dessa data
			const ha40 = diasAtras(40)
			await db
				.update(negociacao)
				.set({ etapa: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO })
				.where(eq(negociacao.id, env.n.id.value))
			const { id } = await criarProcesso({
				negociacaoId: env.n.id.value,
				abertoPor: ADMIN_ID,
				etapa: EtapaProcesso.CONFORME,
				encerradoEm: ha40,
				enviadoEm: diasAtras(41),
				banco: Banco.CAIXA,
				protocolo: null,
				creditoResultado: 'APROVADO_30',
				creditoEm: diasAtras(45),
				creditoPor: ADMIN_ID,
			})
			await criarEvento({
				acao: 'forcar_etapa',
				entidade: 'processo_caixa',
				entidadeId: id,
				clienteId: CLIENTE_ID,
				dados: {
					etapa: EtapaProcesso.CONFORME,
					de: EtapaProcesso.DOCUMENTOS_RECEBIDOS,
					para: EtapaProcesso.CONFORME,
				},
				em: ha40,
			})
			const contagens = async () => ({
				conformesNoMes: (await resolver(FilaDeProcessos).execute({} as never, gerente)).indicadores
					.conformesNoMes,
				concluidosNoMes: (await resolver(MinhaDisponibilidade).execute({}, correspondente)).concluidosNoMes,
			})
			expect(await contagens()).toEqual({ conformesNoMes: 0, concluidosNoMes: 0 })

			await resolver(RegistrarProtocoloDoEnvio).execute({ id, protocolo: 'CX-40-DIAS' }, correspondente)
			expect(await contagens()).toEqual({ conformesNoMes: 0, concluidosNoMes: 0 })
			// o contrato também repete a etapa na trilha (`registrar_contrato_assinado`): é o irmão do defeito
			await resolver(RegistrarContratoAssinado).execute({ id }, gerente)
			expect(await contagens()).toEqual({ conformesNoMes: 0, concluidosNoMes: 0 })
			// e o "desde quando" da C02 segue o da conformidade
			const c02 = await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)
			expect(Date.now() - c02.processo.naEtapaDesdeEm.getTime()).toBeGreaterThan(39 * 24 * 3600 * 1000)
		})

		it('P2-4 · duas atribuições da mesma tela "sem correspondente": a segunda é recusada e a primeira fica', async () => {
			await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir(gerente)
			const atribuir = (destinoId: string) =>
				resolver(RedistribuirProcessos).execute(
					{ processoIds: [env.n.id.value], destinoId, correspondenteEsperadoId: null } as never,
					gerente,
				)
			await atribuir(OUTRO_CORRETOR)
			const segunda = await erroDe(atribuir(correspondente.usuario.id))
			expect(segunda.message).toContain('CORRESPONDENTE_MUDOU')
			expect((await env.ns.findById(env.n.id.value))?.correspondenteId?.value).toBe(OUTRO_CORRETOR)
			expect((await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)).correspondente?.id).toBe(
				OUTRO_CORRETOR,
			)
			// com o correspondente que a tela via, a troca passa
			await resolver(RedistribuirProcessos).execute(
				{
					processoIds: [env.n.id.value],
					destinoId: correspondente.usuario.id,
					correspondenteEsperadoId: OUTRO_CORRETOR,
				} as never,
				gerente,
			)
			expect((await env.ns.findById(env.n.id.value))?.correspondenteId?.value).toBe(correspondente.usuario.id)
		})

		/**
		 * P2-5 (LGPD): o envio forçado grava a Caixa. Com outro processo do cliente enviado ao Banco do Brasil, a resposta de
		 * "com quem compartilhamos" nomeia os dois, e não só o do outro processo.
		 */
		it('P2-5 · a resposta de compartilhamento nomeia o banco do envio forçado ao lado do de outro processo', async () => {
			const emp = await criarEmpreendimento()
			const antiga = await criarNegociacao({
				clienteId: CLIENTE_ID,
				unidadeId: null,
				empreendimentoId: emp.id,
				preferenciaAndar: 'TERREO',
				corretorId: CORRETOR_ID,
				correspondenteId: correspondente.usuario.id,
				etapa: 'CANCELADA',
			})
			await criarProcesso({
				negociacaoId: antiga.id,
				abertoPor: correspondente.usuario.id,
				etapa: 'CANCELADO',
				encerradoEm: new Date(Date.now() - 20 * 24 * 3600 * 1000),
				protocolo: 'BB-1',
				enviadoEm: new Date(Date.now() - 30 * 24 * 3600 * 1000),
				banco: 'BANCO_DO_BRASIL',
			})
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await forcar({
				entidade: 'processo_caixa',
				id,
				para: EtapaProcesso.EM_ANALISE,
				motivo: MOTIVO,
				resultadoDoCredito: 'APROVADO_30',
			})
			const pedido = await criarPedidoTitular({
				clienteId: CLIENTE_ID,
				meioConfirmacao: 'CONTATO_CADASTRADO',
				registradoPor: ADMIN_ID,
				tipo: 'COMPARTILHAMENTO',
				estado: 'EM_ANALISE',
			})
			const detalhe = await resolver(DetalheDoPedidoDoTitular).execute({ id: pedido.id }, gerente)
			expect(detalhe.respostaSugerida).toContain('com o Banco do Brasil e a Caixa Econômica Federal, para')
		})

		/**
		 * Revisão 3 (LGPD): o envio real ao Banco do Brasil, a volta à Simulação (que apaga o banco do processo) e o avanço
		 * de novo (que grava a Caixa). Os dados foram aos dois: a resposta de "com quem compartilhamos" nomeia os dois.
		 */
		it('revisão 3 · voltar e avançar não apaga da resposta de compartilhamento o banco do envio real', async () => {
			await anexarAsDuasLevas(env.bed, env.n)
			const { id } = await abrir()
			await env.bed
				.resolve<RegistrarAnaliseDeCredito>(RegistrarAnaliseDeCredito)
				.execute({ id, resultado: 'APROVADO_30' } as never, correspondente)
			await env.bed
				.resolve<RegistrarSimulacao>(RegistrarSimulacao)
				.execute({ id, ...simulacaoComPdf(env.bed, id) }, correspondente)
			await env.bed.resolve<RegistrarAceiteDaSimulacao>(RegistrarAceiteDaSimulacao).execute({ id }, gerente)
			const { chave } = await env.bed
				.resolve<IniciarFormulario>(IniciarFormulario)
				.execute({ id, contentType: 'application/pdf', tamanhoBytes: PDF_MINIMO.byteLength }, correspondente)
			env.bed.resolve<MockDocumentoStorage>(DocumentoStorage).enviados.set(chave, {
				bytes: PDF_MINIMO,
				contentType: 'application/pdf',
			})
			await env.bed.resolve<LiberarFormulario>(LiberarFormulario).execute({ id, chave }, correspondente)
			await env.bed.resolve<RegistrarAssinadoRecebido>(RegistrarAssinadoRecebido).execute({ id }, gerente)
			await env.bed
				.resolve<RegistrarEnvioACaixa>(RegistrarEnvioACaixa)
				.execute(
					{ id, protocolo: 'BB-1', enviadoEm: new Date(), banco: 'BANCO_DO_BRASIL' } as never,
					correspondente,
				)
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.SIMULACAO, motivo: MOTIVO })
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.EM_ANALISE, motivo: MOTIVO })
			expect((await processos().findById(id))?.banco).toBe(Banco.CAIXA)
			const pedido = await criarPedidoTitular({
				clienteId: CLIENTE_ID,
				meioConfirmacao: 'CONTATO_CADASTRADO',
				registradoPor: ADMIN_ID,
				tipo: 'COMPARTILHAMENTO',
				estado: 'EM_ANALISE',
			})
			const detalhe = await resolver(DetalheDoPedidoDoTitular).execute({ id: pedido.id }, gerente)
			// os dois bancos, em qualquer ordem: o envio real e o forçado têm a hora de relógios diferentes (o da API e o do
			// banco), e a ordem entre eles no mesmo milissegundo não é garantida
			expect(detalhe.respostaSugerida).toContain('Banco do Brasil')
			expect(detalhe.respostaSugerida).toContain('Caixa Econômica Federal')
		})

		it('menor · depois da volta à simulação, a C02 da gerente só oferece o aceite com a simulação nova', async () => {
			await anexarPrimeiraLeva(env.bed, env.n)
			const { id } = await abrir()
			await resolver(RegistrarAnaliseDeCredito).execute(
				{ id, resultado: 'APROVADO_30' } as never,
				correspondente,
			)
			await resolver(RegistrarSimulacao).execute({ id, ...simulacaoComPdf(env.bed, id) }, correspondente)
			const acoes = async () => (await resolver(ProcessoDoCorrespondente).execute({ id }, gerente)).acoes
			expect(await acoes()).toContain('REGISTRAR_ACEITE')
			await resolver(RegistrarAceiteDaSimulacao).execute({ id }, corretor)
			await forcar({ entidade: 'processo_caixa', id, para: EtapaProcesso.SIMULACAO, motivo: MOTIVO })
			expect(await acoes()).not.toContain('REGISTRAR_ACEITE')

			await resolver(RegistrarSimulacao).execute({ id, ...simulacaoComPdf(env.bed, id) }, correspondente)
			expect(await acoes()).toContain('REGISTRAR_ACEITE')
			// o irmão: o "Refazer simulação" do correspondente também pede a nova antes do aceite
			await resolver(RegistrarAceiteDaSimulacao).execute({ id }, corretor)
			await resolver(RefazerSimulacao).execute({ id, motivo: 'O banco mudou a taxa' }, correspondente)
			expect(await acoes()).not.toContain('REGISTRAR_ACEITE')
		})
	})
})
