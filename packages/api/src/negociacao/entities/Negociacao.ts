import { PreferenciaAndar } from '@estoque/enums'
import { ETAPAS_TERMINAIS, EtapaNegociacao, ORDEM } from '@negociacao/enums'
import type { DomainErrors } from '@negociacao/errors'
import { AggregateRoot } from '@shared/entities'
import { comissaoDe, dinheiroNormalizado, Id, percentualNormalizado } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface NegociacaoProps {
	id: string
	clienteId: string
	/**
	 * Do banco, sempre. Opcionais aqui para quem monta a de antes à mão (testes) e para o Mock, que guarda a
	 * de antes criada sem o empreendimento (o banco o derivaria da unidade).
	 */
	empreendimentoId?: string | null
	preferenciaAndar?: PreferenciaAndar | null
	/** Só a negociação de antes da task 93 tem unidade. */
	unidadeId: string | null
	corretorId: string
	interesseId: string
	correspondenteId: string | null
	etapa: EtapaNegociacao
	encerradaEm: Date | null
	/**
	 * Até quando o corretor alcança os documentos depois do fim. Gravado no encerramento com o
	 * prazo vigente naquele instante — mudar a regra depois não mexe em quem já encerrou (spec
	 * `2026-09-23-prazo-de-acesso-editavel-design.md`). Nulo enquanto a negociação vive.
	 */
	acessoCorretorAte: Date | null
	motivoEncerramento: string | null
	/**
	 * A venda congelada na assinatura do contrato (task 70). Opcional no `restore`: o contrato
	 * assinado antes da 0057 sem unidade conhecida fica sem, e os testes que montam negociação à mão
	 * não precisam dizer.
	 */
	venda?: Venda | null
}

/**
 * O VGV e a comissão de uma negociação, gravados uma vez, quando o contrato é assinado (decisão 11 da
 * supertask de 29/09). Mudar o preço da unidade ou o percentual da `G05` depois não mexe aqui, como
 * o prazo de acesso do corretor. Dinheiro e percentual são texto decimal com duas casas.
 */
export interface Venda {
	/** O valor da unidade no instante da assinatura. */
	vgv: string
	contratoAssinadoEm: Date
	/** O percentual da `G05` naquele instante; nulo se o Gerente ainda não o tinha definido. */
	comissaoPercentual: string | null
	/** VGV × percentual, ao centavo (`comissaoDe`); nulo junto com o percentual. */
	comissao: string | null
	/**
	 * Quem vendeu: o corretor da negociação no instante da assinatura (task 73, decisão do Pablo de
	 * 30/09). Nunca muda depois: a transferência de carteira e a saída do corretor mudam o
	 * `corretorId`, e a venda continua de quem a fez. Nulo só no contrato que a API de antes assinou
	 * enquanto a 0062 já estava aplicada, até o backfill dela rodar de novo (docs/migrations-pendentes.md).
	 */
	vendedorId: string | null
}

/** O que a assinatura informa: o preço da unidade e o percentual vigente, sem normalizar. */
export interface Assinatura {
	vgv: string
	comissaoPercentual: string | null
	em: Date
}

const MS_POR_DIA = 24 * 60 * 60 * 1000

/**
 * As etapas em que a negociação pode ter venda: o contrato e o que vem depois dele. A cancelada
 * entra porque o Gerente cancela depois do contrato (decisão 7a) e a venda fica, como histórico.
 */
const ETAPAS_COM_CONTRATO: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.CONTRATO_ASSINADO,
	EtapaNegociacao.IMOVEL_ENTREGUE,
	EtapaNegociacao.CANCELADA,
])

/**
 * Para onde a negociação aponta, copiado do interesse (task 93): o empreendimento com a preferência de
 * andar, ou a unidade, no interesse de antes.
 */
export type AlvoDaNegociacao =
	| { empreendimentoId: string; preferenciaAndar: PreferenciaAndar; unidadeId?: undefined }
	| { unidadeId: string; empreendimentoId?: string | null; preferenciaAndar?: null }

export type NovaNegociacao = AlvoDaNegociacao & {
	clienteId: string
	corretorId: string
	interesseId: string
	correspondenteId: string | null
}

/**
 * A venda, do bloqueio da unidade à entrega das chaves.
 *
 * A entidade decide **quando** a unidade se move; quem diz se a transição é legal é a
 * entidade `Unidade`. Por isso nada aqui toca no estoque diretamente — o usecase lê o mapa
 * `MOVIMENTO_DE_UNIDADE` e chama o método correspondente lá.
 */
export class Negociacao extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		readonly empreendimentoId: Id | null,
		readonly preferenciaAndar: PreferenciaAndar | null,
		private unidade: Id | null,
		readonly corretorId: Id,
		readonly interesseId: Id,
		private correspondente: Id | null,
		private etapaAtual: EtapaNegociacao,
		private encerrada: Date | null,
		private acessoAte: Date | null,
		private motivo: string | null,
		private vendaGravada: Venda | null,
	) {
		super(id)
	}

	static criar(props: NovaNegociacao): Negociacao {
		if (props.unidadeId === undefined && !Object.values(PreferenciaAndar).includes(props.preferenciaAndar)) {
			throw new BaseError<DomainErrors>('NEGOCIACAO_CORROMPIDA', {
				motivo: 'sem unidade exige preferência de andar',
				valor: props.preferenciaAndar,
			})
		}
		return new Negociacao(
			new Id(),
			new Id(props.clienteId),
			props.empreendimentoId ? new Id(props.empreendimentoId) : null,
			props.unidadeId === undefined ? props.preferenciaAndar : null,
			props.unidadeId === undefined ? null : new Id(props.unidadeId),
			new Id(props.corretorId),
			new Id(props.interesseId),
			props.correspondenteId ? new Id(props.correspondenteId) : null,
			EtapaNegociacao.INICIADA,
			null,
			null,
			null,
			null,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: NegociacaoProps): Negociacao {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('NEGOCIACAO_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(EtapaNegociacao).includes(props.etapa)) {
			corromper('etapa desconhecida', props.etapa)
		}
		// A sem unidade (task 93) sempre tem a preferência; a de antes, com unidade, nunca teve.
		if (props.unidadeId === null && (props.preferenciaAndar ?? null) === null) {
			corromper('sem unidade exige preferência de andar', props.preferenciaAndar)
		}

		const terminal = ETAPAS_TERMINAIS.has(props.etapa)
		if (terminal && props.encerradaEm === null) {
			corromper(`${props.etapa} exige data de encerramento`, props.encerradaEm)
		}
		if (!terminal && props.encerradaEm !== null) {
			corromper(`${props.etapa} não admite data de encerramento`, props.encerradaEm)
		}
		/** Encerrada sem data de acesso seria acesso eterno ou nenhum, conforme quem lê. */
		if ((props.encerradaEm === null) !== (props.acessoCorretorAte === null)) {
			corromper(
				'acesso do corretor só existe, e sempre existe, depois do encerramento',
				props.acessoCorretorAte,
			)
		}

		const cancelada = props.etapa === EtapaNegociacao.CANCELADA
		const temMotivo = props.motivoEncerramento !== null && props.motivoEncerramento.trim() !== ''
		if (cancelada && !temMotivo) {
			corromper('negociação cancelada exige motivo', props.motivoEncerramento)
		}
		if (!cancelada && props.motivoEncerramento !== null) {
			corromper(`${props.etapa} não admite motivo de encerramento`, props.motivoEncerramento)
		}

		const venda = props.venda ?? null
		if (venda) {
			if (!ETAPAS_COM_CONTRATO.has(props.etapa)) {
				corromper(`${props.etapa} não admite venda`, venda)
			}
			if (dinheiroNormalizado(venda.vgv) !== venda.vgv) corromper('VGV fora do formato', venda.vgv)
			const esperada =
				venda.comissaoPercentual === null || percentualNormalizado(venda.comissaoPercentual) === null
					? null
					: comissaoDe(venda.vgv, venda.comissaoPercentual)
			if ((venda.comissaoPercentual === null) !== (venda.comissao === null) || venda.comissao !== esperada) {
				corromper('comissão que não é VGV × percentual', venda)
			}
		}

		return new Negociacao(
			new Id(props.id),
			new Id(props.clienteId),
			props.empreendimentoId ? new Id(props.empreendimentoId) : null,
			props.preferenciaAndar ?? null,
			props.unidadeId !== null ? new Id(props.unidadeId) : null,
			new Id(props.corretorId),
			new Id(props.interesseId),
			props.correspondenteId !== null ? new Id(props.correspondenteId) : null,
			props.etapa,
			props.encerradaEm,
			props.acessoCorretorAte,
			props.motivoEncerramento,
			venda ? { ...venda } : null,
		)
	}

	/** Só a negociação de antes da task 93; a nova aponta o empreendimento e a preferência de andar. */
	get unidadeId(): Id | null {
		return this.unidade
	}

	/** O que o evento de auditoria e as respostas levam do alvo (task 93). */
	get alvo(): {
		empreendimentoId: string | null
		preferenciaAndar: PreferenciaAndar | null
		unidadeId: string | null
	} {
		return {
			empreendimentoId: this.empreendimentoId?.value ?? null,
			preferenciaAndar: this.preferenciaAndar,
			unidadeId: this.unidade?.value ?? null,
		}
	}

	get correspondenteId(): Id | null {
		return this.correspondente
	}

	get etapa(): EtapaNegociacao {
		return this.etapaAtual
	}

	get encerradaEm(): Date | null {
		return this.encerrada
	}

	get acessoCorretorAte(): Date | null {
		return this.acessoAte
	}

	get motivoEncerramento(): string | null {
		return this.motivo
	}

	get venda(): Venda | null {
		return this.vendaGravada ? { ...this.vendaGravada } : null
	}

	get estaAtiva(): boolean {
		return !ETAPAS_TERMINAIS.has(this.etapaAtual)
	}

	/**
	 * Um passo na `ORDEM`. A entrega é a última, e encerra.
	 *
	 * `prazoDeAcessoDias` é o prazo da `G05` que vale agora. Obrigatório mesmo nos passos que não
	 * encerram: um padrão aqui deixaria calado o usecase que esquecesse de ler a regra.
	 */
	avancar(prazoDeAcessoDias: number): void {
		this.exigirAtiva(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		const posicao = ORDEM.indexOf(this.etapaAtual)
		const proxima = posicao >= 0 ? ORDEM[posicao + 1] : undefined

		if (!proxima) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_NEGOCIACAO_INVALIDA', {
				de: this.etapaAtual,
				motivo: 'não há próxima etapa',
			})
		}
		/** O contrato não nasce sem VGV: é `assinarContrato`, com o valor da unidade. */
		if (proxima === EtapaNegociacao.CONTRATO_ASSINADO) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_NEGOCIACAO_INVALIDA', {
				de: this.etapaAtual,
				motivo: 'o contrato se registra com a venda (assinarContrato)',
			})
		}

		this.etapaAtual = proxima
		if (ETAPAS_TERMINAIS.has(proxima)) this.encerrar(prazoDeAcessoDias)
	}

	/**
	 * `FINANCIAMENTO_EM_ANDAMENTO → CONTRATO_ASSINADO`, congelando a venda (task 70): o VGV é o preço
	 * da unidade agora, e a comissão, VGV × o percentual da `G05` agora. Sem percentual definido, a
	 * venda fica sem comissão. O vendedor é o corretor da negociação agora (task 73), quem quer que
	 * registre o contrato. Valida tudo antes de mudar qualquer coisa.
	 */
	assinarContrato(assinatura: Assinatura): void {
		if (this.etapaAtual !== EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_NEGOCIACAO_INVALIDA', {
				de: this.etapaAtual,
				para: EtapaNegociacao.CONTRATO_ASSINADO,
			})
		}
		const vgv = dinheiroNormalizado(assinatura.vgv)
		if (vgv === null) {
			throw new BaseError<DomainErrors>('VENDA_INVALIDA', { campo: 'vgv', valor: assinatura.vgv })
		}
		const percentual =
			assinatura.comissaoPercentual === null ? null : percentualNormalizado(assinatura.comissaoPercentual)
		if (assinatura.comissaoPercentual !== null && percentual === null) {
			throw new BaseError<DomainErrors>('VENDA_INVALIDA', {
				campo: 'comissaoPercentual',
				valor: assinatura.comissaoPercentual,
			})
		}

		this.etapaAtual = EtapaNegociacao.CONTRATO_ASSINADO
		this.vendaGravada = {
			vgv,
			contratoAssinadoEm: assinatura.em,
			comissaoPercentual: percentual,
			comissao: percentual === null ? null : comissaoDe(vgv, percentual),
			vendedorId: this.corretorId.value,
		}
	}

	/**
	 * O "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): do financiamento de volta ao início, fora da `ORDEM`.
	 * Quem chama confere que não há processo vivo na Caixa (sem ele a negociação ficaria no início com o processo
	 * andando) e grava o motivo na auditoria. Do contrato não se volta: a venda congelada sairia
	 * (`VOLTA_APAGARIA_VENDA`, no usecase).
	 */
	voltarAoInicio(): void {
		this.exigirAtiva(EtapaNegociacao.INICIADA)
		if (this.etapaAtual !== EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO) {
			throw new BaseError<DomainErrors>('ETAPA_DE_DESTINO_INVALIDA', {
				de: this.etapaAtual,
				para: EtapaNegociacao.INICIADA,
			})
		}
		this.etapaAtual = EtapaNegociacao.INICIADA
	}

	/**
	 * Chamado por `CancelarNegociacao` (o corretor até o financiamento; o Gerente depois do contrato) e,
	 * até a fase 2, por `AprovarSolicitacao` para pedidos antigos. A entidade aceita qualquer etapa
	 * ativa; quem cancela em qual etapa é regra do usecase.
	 */
	cancelar(motivo: string, prazoDeAcessoDias: number): void {
		this.exigirAtiva(EtapaNegociacao.CANCELADA)

		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO', { negociacaoId: this.id.value })
		}

		this.etapaAtual = EtapaNegociacao.CANCELADA
		this.encerrar(prazoDeAcessoDias)
		this.motivo = motivo
	}

	/** Carimba o fim e, junto, até quando o corretor ainda alcança os documentos. */
	private encerrar(prazoDeAcessoDias: number): void {
		const agora = new Date()
		this.encerrada = agora
		this.acessoAte = new Date(agora.getTime() + prazoDeAcessoDias * MS_POR_DIA)
	}

	/**
	 * A troca aprovada. Libera a anterior e bloqueia a nova é trabalho do usecase, na mesma
	 * transação; aqui só muda para onde a negociação aponta.
	 */
	trocarUnidade(unidadeId: string): void {
		this.exigirAtiva(this.etapaAtual)
		// Task 93: a negociação nova não tem unidade, então não há de qual trocar.
		if (this.unidade === null) {
			throw new BaseError<DomainErrors>('NEGOCIACAO_SEM_UNIDADE', { id: this.id.value })
		}
		this.unidade = new Id(unidadeId)
	}

	atribuirCorrespondente(correspondenteId: string): void {
		this.exigirAtiva(this.etapaAtual)
		this.correspondente = new Id(correspondenteId)
	}

	private exigirAtiva(destino: EtapaNegociacao): void {
		if (!this.estaAtiva) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_NEGOCIACAO_INVALIDA', {
				de: this.etapaAtual,
				para: destino,
			})
		}
	}
}

/**
 * O alvo da negociação, copiado do interesse (task 93): o empreendimento com a preferência de andar, ou a
 * unidade do interesse de antes (o empreendimento dela vem junto, se o interesse já o tem).
 */
export function alvoDoInteresse(interesse: {
	empreendimentoId: Id | null
	preferenciaAndar: PreferenciaAndar | null
	unidadeId: Id | null
}): AlvoDaNegociacao {
	if (interesse.unidadeId) {
		return {
			unidadeId: interesse.unidadeId.value,
			empreendimentoId: interesse.empreendimentoId?.value ?? null,
		}
	}
	return {
		empreendimentoId: interesse.empreendimentoId?.value as string,
		preferenciaAndar: interesse.preferenciaAndar as PreferenciaAndar,
	}
}
