// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { AvancarEtapa } from '@negociacao/usecases'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases/AvancarEtapa'
import { reavaliarPreAnalise, type TrocaNaTrilha, trocaNaTrilha } from '@pre-analise/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import type { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ProcessoCaixa } from '../entities'
import type { ApplicationErrors } from '../errors'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { IdOutput } from './schemas'

/** Cobrada duas vezes: antes do `INSERT`, pela mensagem, e depois da trava, pela verdade. */
function exigirEtapaQueAbreProcesso(estaAtiva: boolean, etapa: EtapaNegociacao): void {
	if (!estaAtiva) throw new BaseError('NEGOCIACAO_ENCERRADA', { etapa })
	if (etapa !== EtapaNegociacao.INICIADA && etapa !== EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { etapa })
}

/**
 * Processo vivo exige quem o trabalhe. Sem correspondente na negociação, só a sinalização
 * "documentação anexada" abre, porque é ela que traz o correspondente escolhido. Cobrada como a
 * etapa: antes do `INSERT` e depois da trava.
 *
 * A gerente é a exceção (pedido da Jhulyenne, 21/12): ela controla casos feitos por fora do Hub, às vezes sem
 * correspondente nenhum, e conduz o processo ela mesma até atribuir um (`RedistribuirProcessos`).
 */
function exigirCorrespondente(atual: Id | null, escolhido: string | null, quemAbre: Papel | undefined): void {
	if (quemAbre === Papel.GERENTE) return
	if (!atual && !escolhido) throw new BaseError('NEGOCIACAO_SEM_CORRESPONDENTE')
}

const Input = z.object({ negociacaoId: z.uuid() })
const Output = IdOutput

/** O processo aberto e a troca da pré-análise que a abertura encerrou (task 106.5). */
export interface Aberto {
	id: string
	preAnalise: TrocaNaTrilha
}

/**
 * O processo nasce. Corretor e correspondente abrem (decisão 9 da spec
 * `2026-09-23-hub-sem-admin-design.md`); o administrador geral saiu na fase 1D.
 *
 * **O corretor abre só pela sinalização** (`conducao/usecases/SinalizarDocumentacaoAnexada`), pela
 * entrada `naSinalizacao`. A rota `POST /processos-caixa` é do correspondente: reabrir depois de um
 * `RECUSADO` e a negociação que ganhou correspondente antes da fase 1D. O corretor que a chama
 * recebe `USE_A_SINALIZACAO` (409), porque a abertura direta pularia a conferência da leva e o
 * aviso ao correspondente (review interna de 24/09).
 *
 * `papeis` mantém o corretor de propósito: sem ele, a rota responderia 403, que diz "você não pode"
 * quando o certo é "abra pela sinalização". A recusa é no `handle`, que só a rota alcança.
 */
@injectable()
export class AbrirProcessoCaixa extends Handler<typeof Input, typeof Output> {
	readonly name = 'abrir_processo_caixa'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly avancarEtapa: AvancarEtapa,
		private readonly documentos: DocumentoRepository,
		private readonly jornadas: JornadaRepository,
		private readonly preAnalises: PreAnaliseRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly processosDoCorrespondente: ProcessosDoCorrespondente,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (ctx.usuario?.papel === Papel.CORRETOR) throw new BaseError<ApplicationErrors>('USE_A_SINALIZACAO')
		const { id } = await this.abrir(input.negociacaoId, ctx, null)
		return { id }
	}

	/**
	 * Entrada interna da sinalização "documentação anexada"; não é campo aceito no HTTP, senão o
	 * corretor escolheria o próprio correspondente.
	 *
	 * Recebe o correspondente já escolhido e o grava na negociação **depois** da trava dela — a
	 * atribuição é uma escrita na negociação, e a negociação é a última trava do financiamento.
	 * Negociação que já tem correspondente fica com ele, salvo quando é o `substitui`: o que a
	 * sinalização achou inativo ou indisponível. Se, travada, a negociação estiver com outro (uma
	 * redistribuição que commitou no meio), esse outro fica.
	 *
	 * Não passa pelo `execute`: o papel é conferido aqui, como em `AvancarEtapa.peloFinanciamento`,
	 * e a auditoria conta na execução de quem chamou, pelo `ctx` repassado.
	 *
	 * Devolve também a troca da pré-análise que a abertura encerrou (task 106.5), para a trilha da sinalização (E-12).
	 */
	async naSinalizacao(
		negociacaoId: string,
		correspondenteId: string,
		ctx: ExecutionContext,
		substitui: string | null = null,
	): Promise<Aberto> {
		if (!ctx.usuario) throw new BaseError('NAO_AUTENTICADO')
		if (ctx.usuario.papel !== Papel.CORRETOR) throw new BaseError('NAO_AUTORIZADO')
		return this.abrir(negociacaoId, ctx, correspondenteId, substitui)
	}

	/**
	 * Entrada interna do "Avançar para…" da negociação (`conducao/usecases/ForcarEtapa`): a gerente abre o processo
	 * como parte do forçar, e o evento leva `peloForcar` para o aviso da gerente sair só do evento do forçar, com o
	 * motivo (revisão antes da PR: o corretor e o correspondente recebiam "abriu o processo" e "avançou uma etapa"
	 * pela mesma ação). Não passa pelo `execute`, como a `naSinalizacao`.
	 */
	async peloForcar(negociacaoId: string, ctx: ExecutionContext): Promise<Aberto> {
		if (!ctx.usuario) throw new BaseError('NAO_AUTENTICADO')
		if (ctx.usuario.papel !== Papel.GERENTE) throw new BaseError('NAO_AUTORIZADO')
		return this.abrir(negociacaoId, ctx, null, null, true)
	}

	private async abrir(
		negociacaoId: string,
		ctx: ExecutionContext,
		correspondenteEscolhido: string | null,
		substitui: string | null = null,
		peloForcar = false,
	): Promise<Aberto> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const n = await carregarNegociacaoNoAlcance(this.negociacoes, negociacaoId, ctx.usuario!, tx)
			exigirEtapaQueAbreProcesso(n.estaAtiva, n.etapa)
			exigirCorrespondente(n.correspondenteId, correspondenteEscolhido, ctx.usuario?.papel)
			const p = ProcessoCaixa.criar({ negociacaoId: n.id.value, abertoPor: ctx.usuario!.id })
			await this.processos.salvar(p, tx)
			/**
			 * A leitura de cima responde o 404 e o alcance com a mensagem certa, mas é `SELECT`
			 * cru: entre ela e este ponto um cancelamento pode ter commitado, soltado a unidade e
			 * escrito `CANCELADA`. Sem a trava, o avanço abaixo regravaria
			 * `FINANCIAMENTO_EM_ANDAMENTO` por cima — negociação viva, apartamento livre.
			 *
			 * A trava vem depois do `INSERT` de propósito. `RegistrarContratoAssinado` e
			 * `CancelarNegociacao` travam o processo antes da negociação; travar na ordem inversa aqui
			 * fecharia o ciclo de deadlock. Negociação é sempre a última trava do financiamento — e é
			 * por isso que a atribuição da sinalização acontece aqui embaixo, e não antes do `INSERT`.
			 */
			const travada = await this.negociacoes.findByIdTravada(n.id.value, tx)
			if (!travada) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA')
			exigirEtapaQueAbreProcesso(travada.estaAtiva, travada.etapa)
			exigirCorrespondente(travada.correspondenteId, correspondenteEscolhido, ctx.usuario?.papel)
			const atual = travada.correspondenteId?.value ?? null
			if (correspondenteEscolhido && atual !== correspondenteEscolhido && (!atual || atual === substitui)) {
				travada.atribuirCorrespondente(correspondenteEscolhido)
				await this.negociacoes.save(travada, tx)
			}
			// O avanço relê a negociação travada, já com o correspondente gravado acima.
			if (travada.etapa === EtapaNegociacao.INICIADA)
				await this.avancarEtapa.peloFinanciamento(
					n.id.value,
					EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
					contexto,
				)
			/**
			 * O processo aberto encerra a pré-análise do cliente (task 106.5, E-4, E-7): a análise segue no processo. A
			 * `pre_analise` é a última trava, depois do processo e da negociação. Com o processo vivo o predicado é falso,
			 * então a reavaliação só encerra ou não faz nada: nunca escolhe, e não lê `usuario` depois da negociação (a
			 * saída do correspondente trava `usuario` e depois a negociação; ler na ordem inversa fecharia o ciclo).
			 */
			const troca = await reavaliarPreAnalise(
				{
					documentos: this.documentos,
					negociacoes: this.negociacoes,
					processosCaixa: this.processos,
					jornadas: this.jornadas,
					preAnalises: this.preAnalises,
					usuarios: this.usuarios,
					processosDoCorrespondente: this.processosDoCorrespondente,
				},
				n.clienteId.value,
				tx,
			)
			// O `avancar_etapa` da negociação, quando houver, é gravado pelo `AvancarEtapa`, na mesma transação.
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: n.clienteId.value,
				// quem perdeu o acesso da pré-análise que a abertura encerrou (E-12, LGPD), como na recusa
				dados: {
					etapa: p.etapa,
					preAnalise: trocaNaTrilha(troca),
					...(peloForcar ? { peloForcar: true as const } : {}),
				},
			})
			return { id: p.id.value, preAnalise: trocaNaTrilha(troca) }
		})
	}
}
