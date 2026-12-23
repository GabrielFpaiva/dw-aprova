import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { ApplicationErrors } from '@conducao/errors'
import { PAPEL_DO_GERENTE } from '@conducao/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { Financeiro } from '@financeiro/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { FinanceiroRepository } from '@financeiro/repositories'
import { PROTOCOLO_MAXIMO, type ProcessoCaixa } from '@financiamento/entities'
import { EtapaProcesso, ResultadoAnaliseCredito } from '@financiamento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository, RetornoCaixaRepository } from '@financiamento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { carregarProcessoDoCliente } from '@financiamento/usecases/carregarProcesso'
import { conferirLevas } from '@financiamento/usecases/conferirLevas'
import { EstadoLead } from '@lead/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository, EnvioDoLeadRepository, LeadRepository } from '@lead/repositories'
import { retirarEnvioDaDistribuicao } from '@lead/usecases/envioRetirado'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvancarEtapa } from '@negociacao/usecases'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases/AvancarEtapa'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** O que a gerente pode forçar: o lead, a negociação e o processo da Caixa. */
export const ENTIDADES_DO_FORCAR = ['lead', 'negociacao', 'processo_caixa'] as const
export type EntidadeDoForcar = (typeof ENTIDADES_DO_FORCAR)[number]

/** O tamanho do motivo, aparado, como o do cancelamento (`CancelarNegociacao`). */
export const MOTIVO_DO_FORCAR = { minimo: 1, maximo: 500 } as const

export const ForcarEtapaInputSchema = z.object({
	entidade: z.enum(ENTIDADES_DO_FORCAR),
	id: z.uuid(),
	para: z.string().trim().min(1).max(40),
	/**
	 * A etapa e a direção que a tela mostrou (revisão da #441): conferidas depois da trava. Com a etapa mudada no meio,
	 * a resposta é 409 `ETAPA_MUDOU`, e não um "Avançar para…" que vira volta e apaga o que as etapas registraram.
	 */
	de: z.string().trim().min(1).max(40),
	direcao: z.enum(['AVANCAR', 'VOLTAR']),
	motivo: z.string().trim().min(MOTIVO_DO_FORCAR.minimo).max(MOTIVO_DO_FORCAR.maximo),
	/**
	 * O resultado da análise de crédito feita por fora: só quando o destino do processo é a própria análise e ela não
	 * está gravada (o `CHECK` da etapa pede o aprovado). Só os que aprovam: o recusado tem caminho próprio.
	 */
	resultadoDoCredito: z
		.enum([ResultadoAnaliseCredito.APROVADO_30, ResultadoAnaliseCredito.APROVADO_25])
		.optional(),
	/**
	 * O protocolo do envio feito por fora, opcional (revisão da #441, decisão do Gabriel em 22/12): o avanço que chega ao
	 * envio ou além sem envio registrado, inclusive o contrato forçado da negociação, grava a data de agora sozinho e
	 * não pergunta mais nada. Sem protocolo, ele se completa depois (`RegistrarProtocoloDoEnvio`).
	 */
	protocolo: z.string().trim().min(1).max(PROTOCOLO_MAXIMO).optional(),
})

export const ForcarEtapaOutputSchema = z.object({
	entidade: z.enum(ENTIDADES_DO_FORCAR),
	de: z.string(),
	para: z.string(),
	direcao: z.enum(['AVANCAR', 'VOLTAR']),
	puladas: z.array(z.string()),
	desfeitos: z.array(z.string()),
})

/** A linha da negociação que o forçar alcança: a entrega fica com o "Imóvel entregue", que a gerente já tem. */
const LINHA_DA_NEGOCIACAO: readonly EtapaNegociacao[] = [
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
	EtapaNegociacao.CONTRATO_ASSINADO,
]

const ETAPAS_DO_PROCESSO: ReadonlySet<string> = new Set(Object.values(EtapaProcesso))
const ESTADOS_DO_LEAD: ReadonlySet<string> = new Set(Object.values(EstadoLead))

/** As etapas do processo do envio em diante: chegar a elas pula a conferência da segunda leva. */
const DO_ENVIO_EM_DIANTE: ReadonlySet<EtapaProcesso> = new Set([
	EtapaProcesso.DOCUMENTACAO_ENVIADA,
	EtapaProcesso.EM_ANALISE,
	EtapaProcesso.INCONFORME,
	EtapaProcesso.CONFORME,
])

type Saida = z.infer<typeof ForcarEtapaOutputSchema>

/** A etapa gravada, já travada, é a que a tela mostrou; senão, 409 com a de agora. */
function conferirATela(atual: string, mostrada: string): void {
	if (atual !== mostrada) throw new BaseError<ApplicationErrors>('ETAPA_MUDOU', { atual, mostrada })
}

/** A direção que o forçar tomaria é a que a tela pediu: com a mesma etapa, outra direção é destino que não é dela. */
function conferirADirecao(direcao: string, pedida: string, para: string): void {
	if (direcao !== pedida)
		throw new BaseError<ApplicationErrors>('ETAPA_DE_DESTINO_INVALIDA', { para, direcao })
}

/**
 * O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12; seção 4 do plano, itens 16 a 18):
 * ela controla casos feitos por fora do Hub e não pode ficar esperando o corretor ou o correspondente andar uma
 * etapa. Leva o lead, a negociação ou o processo da Caixa a qualquer etapa à frente ou atrás, fora das transições,
 * com motivo obrigatório, num evento `forcar_etapa` (de, para, direção, etapas puladas, o que se desfez e o motivo).
 * O aviso ao corretor e ao correspondente do caso sai do evento (`shared/notificacao/regras.ts`).
 *
 * Só a gerente (decisão do Cauet, 21/12: o Financeiro não). Cada entidade tem a régua dela:
 *
 * - **lead**: entre as etapas do atendimento (`Lead.forcarEtapa`);
 * - **processo**: qualquer etapa da linha, com os marcos e a análise preenchidos ou desfeitos pela
 *   `ProcessoCaixa.forcarEtapa`. Chegar ao envio sem a segunda leva aprovada no Hub é permitido e fica marcado
 *   (`semSegundaLeva`: documentos conferidos por fora). A conformidade abre o financeiro, como o `RegistrarRetorno`;
 * - **negociação**: anda junto com o processo, como hoje. Ao financiamento, abre o processo (a gerente abre sem
 *   correspondente); ao contrato, leva o processo à conformidade (abrindo um, se não houver) e registra o contrato
 *   pelo caminho de sempre (`AvancarEtapa.peloFinanciamento`), com a venda congelada e a unidade reservada. Volta só
 *   do financiamento ao início, e sem processo vivo. Do contrato não volta: a venda congelada sairia.
 *
 * Estados encerrados (negociação cancelada ou entregue, processo cancelado, em conformidade ou com crédito não
 * aprovado, lead recuperado ou sem possibilidade) não saem nem entram por aqui: cada um tem o caminho próprio, e o
 * mínimo seguro é não mexer neles.
 */
@injectable()
export class ForcarEtapa extends Handler<typeof ForcarEtapaInputSchema, typeof ForcarEtapaOutputSchema> {
	readonly name = 'forcar_etapa'
	readonly auditoria = 'registra'
	override readonly papeis = [PAPEL_DO_GERENTE] as const
	readonly inputSchema = ForcarEtapaInputSchema
	readonly outputSchema = ForcarEtapaOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly retornos: RetornoCaixaRepository,
		private readonly financeiros: FinanceiroRepository,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
		private readonly avancarEtapa: AvancarEtapa,
		private readonly abrirProcesso: AbrirProcessoCaixa,
		private readonly envios: EnvioDoLeadRepository,
		private readonly distribuicao: DistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			switch (input.entidade) {
				case 'lead':
					return this.forcarLead(input, ctx, tx)
				case 'processo_caixa': {
					const { processo, clienteId } = await carregarProcessoDoCliente(
						this.processos,
						this.negociacoes,
						input.id,
						{ ...ctx, tx },
						true,
					)
					conferirATela(processo.etapa, input.de)
					return this.forcarProcesso(processo, clienteId, input, ctx, tx)
				}
				case 'negociacao':
					return this.forcarNegociacao(input, ctx, tx)
			}
		})
	}

	private async forcarLead(input: this['input'], ctx: ExecutionContext, tx: Transaction): Promise<Saida> {
		const lead = await this.leads.findById(input.id, escopoDe(ctx.usuario as AuthenticatedUser), tx)
		if (!lead) throw new BaseError('LEAD_NAO_ENCONTRADO')
		if (!ESTADOS_DO_LEAD.has(input.para))
			throw new BaseError<ApplicationErrors>('ETAPA_DE_DESTINO_INVALIDA', { para: input.para })
		// o `findById` com transação trava a linha: a conferência vale até o commit
		conferirATela(lead.estado, input.de)
		const r = lead.forcarEtapa(input.para as EstadoLead)
		conferirADirecao(r.direcao, input.direcao, input.para)
		await this.leads.save(lead, tx)
		/**
		 * A gerente que move o lead o tira da distribuição automática (junção com a #439, coerente com a decisão (a) de
		 * 22/12): o envio que espera o aceite acaba agora, sem contar como perdido, e nenhuma passada o manda a mais
		 * ninguém. Com o lead já travado, na ordem da passada (lead, depois a passagem).
		 */
		const agora = new Date()
		const ultimo = await this.envios.ultimoDoLead(lead.id.value, tx)
		const retirado = ultimo?.aguardando(agora)
			? await retirarEnvioDaDistribuicao(ultimo, agora, this.envios, tx)
			: null
		await this.distribuicao.encerrar(lead.id.value, 'MANUAL', null, agora, tx)
		await this.auditar(tx, ctx, {
			entidade: 'lead',
			entidadeId: lead.id.value,
			clienteId: lead.clienteId?.value ?? null,
			dados: {
				entidade: 'lead',
				...r,
				desfeitos: [],
				motivo: input.motivo,
				...(retirado ? { retirado } : {}),
			},
		})
		return { entidade: 'lead', ...r, desfeitos: [] }
	}

	/**
	 * O processo já travado (`findById` com transação é `FOR UPDATE`). `pelaNegociacao`: o forçar da negociação levou
	 * o processo junto, e o aviso sai só do evento dela.
	 */
	private async forcarProcesso(
		p: ProcessoCaixa,
		clienteId: string,
		input: Pick<this['input'], 'para' | 'motivo' | 'resultadoDoCredito' | 'protocolo'> & {
			direcao?: 'AVANCAR' | 'VOLTAR'
		},
		ctx: ExecutionContext,
		tx: Transaction,
		pelaNegociacao = false,
	): Promise<Saida> {
		if (!ETAPAS_DO_PROCESSO.has(input.para))
			throw new BaseError<ApplicationErrors>('ETAPA_DE_DESTINO_INVALIDA', { para: input.para })
		const para = input.para as EtapaProcesso
		// com correção aberta, a etapa não muda por aqui, para nenhum lado (`ProcessoCaixa.forcarEtapa`, revisão da #441)
		const correcoesAbertas = (await this.retornos.listarDoProcesso(p.id.value, tx))
			.filter(r => r.abrePendencia && !r.resolvidoEm)
			.map(r => r.id.value)
		/**
		 * A segunda leva que o envio cobra (`RegistrarEnvioACaixa`, task 105): a gerente passa sem ela (decisão do
		 * Cauet, 21/12), e o evento marca que os documentos foram conferidos por fora. Só lê: a recusa é do domínio
		 * (`BaseError`), e nenhuma consulta falhou dentro da transação.
		 */
		let semSegundaLeva = false
		if (!DO_ENVIO_EM_DIANTE.has(p.etapa) && DO_ENVIO_EM_DIANTE.has(para)) {
			try {
				await conferirLevas(
					this.clientes,
					this.documentos,
					{ clienteId, negociacaoId: p.negociacaoId.value, ate: 'SEGUNDA' },
					tx,
				)
			} catch (erro) {
				if (!(erro instanceof BaseError)) throw erro
				semSegundaLeva = true
			}
		}
		const tinhaEnvio = p.temEnvio
		const r = p.forcarEtapa(para, (ctx.usuario as AuthenticatedUser).id, {
			resultadoDoCredito: input.resultadoDoCredito ?? null,
			correcoesAbertas,
			protocolo: input.protocolo ?? null,
		})
		if (input.direcao) conferirADirecao(r.direcao, input.direcao, para)
		await this.processos.salvar(p, tx)
		const financeiro = await this.abrirFinanceiro(p, tx)
		await this.auditar(tx, ctx, {
			entidade: 'processo_caixa',
			entidadeId: p.id.value,
			clienteId,
			dados: {
				entidade: 'processo_caixa',
				...r,
				motivo: input.motivo,
				// a trilha do processo (C02, B08) lê a etapa de cada evento
				etapa: p.etapa,
				...(semSegundaLeva ? { semSegundaLeva: true as const } : {}),
				// o envio feito por fora que o avanço gravou (revisão da #441): a data é a do evento, e o protocolo, se veio
				...(!tinhaEnvio && p.temEnvio
					? { envioPorFora: true as const, ...(p.protocolo ? { protocolo: p.protocolo } : {}) }
					: {}),
				...(input.resultadoDoCredito && p.credito?.resultado === input.resultadoDoCredito
					? { resultadoDoCredito: input.resultadoDoCredito }
					: {}),
				...(financeiro ? { financeiroId: financeiro.id.value } : {}),
				...(pelaNegociacao ? { pelaNegociacao: true as const } : {}),
			},
		})
		return { entidade: 'processo_caixa', ...r }
	}

	/** Em conformidade, o financeiro da negociação, como no `RegistrarRetorno`; um por negociação. */
	private async abrirFinanceiro(p: ProcessoCaixa, tx: Transaction): Promise<Financeiro | null> {
		if (p.etapa !== EtapaProcesso.CONFORME) return null
		if (await this.financeiros.daNegociacao(p.negociacaoId.value, tx)) return null
		const financeiro = Financeiro.abrir({ negociacaoId: p.negociacaoId.value, processoId: p.id.value })
		await this.financeiros.salvar(financeiro, tx)
		return financeiro
	}

	private async forcarNegociacao(
		input: this['input'],
		ctx: ExecutionContext,
		tx: Transaction,
	): Promise<Saida> {
		const usuario = ctx.usuario as AuthenticatedUser
		const contexto = { ...ctx, tx }
		/** Alcance primeiro, sem trava, como o cancelamento: a ordem das travas é processo, depois negociação. */
		const lida = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, tx)
		const de = lida.etapa
		conferirATela(de, input.de)
		if (!lida.estaAtiva) throw new BaseError<ApplicationErrors>('FORCAR_DE_ETAPA_ENCERRADA', { de })
		const para = input.para as EtapaNegociacao
		if (!LINHA_DA_NEGOCIACAO.includes(para) || para === de)
			throw new BaseError<ApplicationErrors>('ETAPA_DE_DESTINO_INVALIDA', { de, para: input.para })
		const daqui = LINHA_DA_NEGOCIACAO.indexOf(de)
		const ali = LINHA_DA_NEGOCIACAO.indexOf(para)
		const direcao = ali > daqui ? 'AVANCAR' : 'VOLTAR'
		conferirADirecao(direcao, input.direcao, para)
		const puladas = LINHA_DA_NEGOCIACAO.slice(Math.min(daqui, ali) + 1, Math.max(daqui, ali))
		let processoId: string | null = null

		if (direcao === 'VOLTAR') {
			if (de === EtapaNegociacao.CONTRATO_ASSINADO)
				throw new BaseError<ApplicationErrors>('VOLTA_APAGARIA_VENDA', { de, para })
			const travada = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, tx, true)
			conferirATela(travada.etapa, de)
			/**
			 * O processo vivo conferido depois da trava da negociação (revisão antes da PR): o `AbrirProcessoCaixa` grava o
			 * processo e só então trava a negociação, e segura a trava até o commit. Lido antes, a abertura em voo não
			 * aparecia, e a negociação voltava ao início com o processo novo andando.
			 */
			if (await this.processos.findVivoDaNegociacao(lida.id.value, tx))
				throw new BaseError<ApplicationErrors>('VOLTA_COM_PROCESSO_VIVO', { de, para })
			travada.voltarAoInicio()
			await this.negociacoes.save(travada, tx)
		} else {
			/**
			 * O processo anda junto. O mais recente da negociação ativa: o vivo, ou o encerrado. Em conformidade, o
			 * contrato segue; vivo, vai à conformidade; sem processo (ou cancelado, ou com crédito não aprovado), a
			 * gerente abre um, sem correspondente se a negociação não tem (`AbrirProcessoCaixa`).
			 */
			/**
			 * Ao contrato, o processo vai à conformidade, e a conferência da segunda leva lê o cliente `FOR SHARE`
			 * (`conferirLevas`). Sem processo, a abertura trava a negociação antes disso: a ordem negociação → cliente
			 * cruzava com a saída de carteira (cliente → negociação, `CarteiraDoCorretor.transferir`) e dava 40P01
			 * (revisão antes da PR). O cliente é travado primeiro, na ordem da saída.
			 */
			if (para === EtapaNegociacao.CONTRATO_ASSINADO)
				await this.clientes.findByIdCompartilhado(lida.clienteId.value, tx)
			const ultimo = await this.processos.findAtivoDoCliente(lida.clienteId.value, tx)
			let processo = ultimo && ultimo.negociacaoId.value === lida.id.value ? ultimo : null
			let abriu = false
			if (!processo || (!processo.estaVivo && processo.etapa !== EtapaProcesso.CONFORME)) {
				const aberto = await this.abrirProcesso.peloForcar(lida.id.value, contexto)
				processo = await this.processos.findById(aberto.id, tx)
				abriu = true
			} else if (processo.estaVivo) {
				// a trava do processo antes da negociação, a ordem do financiamento
				processo = await this.processos.findById(processo.id.value, tx)
			}
			if (!processo) throw new BaseError('PROCESSO_NAO_ENCONTRADO')
			processoId = processo.id.value
			/**
			 * A negociação conferida depois da trava (revisão da #441), na ordem processo → negociação: a etapa é a que a tela
			 * mostrou, ou, com o processo aberto agora, o financiamento a que a abertura a levou.
			 */
			const conferida = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, tx, true)
			if (
				conferida.etapa !== de &&
				!(
					abriu &&
					de === EtapaNegociacao.INICIADA &&
					conferida.etapa === EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO
				)
			)
				conferirATela(conferida.etapa, de)

			if (para === EtapaNegociacao.CONTRATO_ASSINADO && processo.etapa !== EtapaProcesso.CONFORME) {
				await this.forcarProcesso(
					processo,
					lida.clienteId.value,
					{ para: EtapaProcesso.CONFORME, motivo: input.motivo, protocolo: input.protocolo },
					ctx,
					tx,
					true,
				)
			}
			// a abertura já leva o início ao financiamento; um processo que já vivia com a negociação no início, não
			const travada = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, tx, true)
			if (travada.etapa === EtapaNegociacao.INICIADA)
				await this.avancarEtapa.peloFinanciamento(
					lida.id.value,
					EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
					contexto,
				)
			if (para === EtapaNegociacao.CONTRATO_ASSINADO)
				await this.avancarEtapa.peloFinanciamento(lida.id.value, EtapaNegociacao.CONTRATO_ASSINADO, contexto)
		}

		await this.auditar(tx, ctx, {
			entidade: 'negociacao',
			entidadeId: lida.id.value,
			clienteId: lida.clienteId.value,
			dados: {
				entidade: 'negociacao',
				de,
				para,
				direcao,
				puladas: [...puladas],
				desfeitos: [],
				motivo: input.motivo,
				...(processoId ? { processoId } : {}),
			},
		})
		return { entidade: 'negociacao', de, para, direcao, puladas: [...puladas], desfeitos: [] }
	}
}
