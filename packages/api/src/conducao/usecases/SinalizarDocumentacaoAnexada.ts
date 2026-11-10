// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { ApplicationErrors } from '@conducao/errors'
import { exigencias, oQueFalta } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorrespondente, segueNaFila } from '@equipe/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const SinalizarDocumentacaoAnexadaInputSchema = z.object({ id: z.uuid() })

export const SinalizarDocumentacaoAnexadaOutputSchema = z.object({
	processoId: z.string(),
	correspondenteId: z.string(),
})

/** As etapas em que `AbrirProcessoCaixa` abre processo; aqui só para responder com o código certo antes. */
const ETAPAS_QUE_ADMITEM_SINALIZACAO: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
])

/**
 * Decisão 6 da spec `2026-09-23-hub-sem-admin-design.md`: o corretor sinaliza que a documentação
 * obrigatória está anexada, e nesse ato o correspondente é atribuído e o processo nasce.
 *
 * Confere a renda e a primeira leva (`exigencias` e `oQueFalta`), escolhe o correspondente por menor carga
 * (`EscolherCorrespondente`) quando nem a negociação nem a pré-análise do cliente (task 106.5) têm um ativo e
 * disponível, e abre o processo
 * por `AbrirProcessoCaixa.naSinalizacao`, que grava o correspondente depois da trava da negociação —
 * a ordem de travas do financiamento, processo antes da negociação. Tudo numa transação.
 *
 * O aviso ao correspondente sai do evento de auditoria (`shared/notificacao/regras.ts`,
 * `PROCESSO_ATRIBUIDO`).
 */
@injectable()
export class SinalizarDocumentacaoAnexada extends Handler<
	typeof SinalizarDocumentacaoAnexadaInputSchema,
	typeof SinalizarDocumentacaoAnexadaOutputSchema
> {
	readonly name = 'sinalizar_documentacao_anexada'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = SinalizarDocumentacaoAnexadaInputSchema
	readonly outputSchema = SinalizarDocumentacaoAnexadaOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly documentos: DocumentoRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly abrirProcesso: AbrirProcessoCaixa,
		private readonly escolherCorrespondente: EscolherCorrespondente,
		private readonly usuarios: UsuarioRepository,
		private readonly clientes: ClienteRepository,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const contexto: ExecutionContext = { ...ctx, tx: transaction }

			/**
			 * Sem trava. A negociação é a última trava do financiamento, e quem a toma é
			 * `AbrirProcessoCaixa`, depois do `INSERT` do processo. As checagens daqui são pela
			 * mensagem; a verdade é cobrada de novo lá, com a linha travada.
			 */
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, transaction)
			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}
			if (!ETAPAS_QUE_ADMITEM_SINALIZACAO.has(negociacao.etapa)) {
				throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_SINALIZACAO', { etapa: negociacao.etapa })
			}
			/** `SELECT` sem `FOR UPDATE`: não trava o processo, então não inverte a ordem. */
			const vivo = await this.processos.findVivoDaNegociacao(negociacao.id.value, transaction)
			if (vivo) {
				throw new BaseError<ApplicationErrors>('DOCUMENTACAO_JA_SINALIZADA', { processoId: vivo.id.value })
			}

			/**
			 * A primeira leva depende da renda (spec `2026-09-28-documentos-em-duas-levas-design.md`):
			 * sem ela não se sabe se o cliente deve contracheque, então a renda vem antes da contagem.
			 */
			// Com trava compartilhada (revisão da #297, a mesma do `conferirLevas`): a renda declarada em voo termina
			// antes, e a leva é a da renda nova. Antes da negociação, que a abertura trava: ninguém trava a negociação e
			// depois o cliente em modo exclusivo.
			const cliente = await this.clientes.findByIdCompartilhado(negociacao.clienteId.value, transaction)
			const renda = cliente?.renda?.tipo ?? null
			if (renda === null) {
				throw new BaseError<ApplicationErrors>('RENDA_NAO_DECLARADA')
			}
			const faltam = oQueFalta(
				exigencias('PRIMEIRA', { renda, estadoCivil: cliente?.estadoCivil ?? null }),
				await this.documentos.findDoCliente(negociacao.clienteId.value, transaction),
				negociacao.id.value,
			)
			if (faltam.length > 0) {
				throw new BaseError<ApplicationErrors>('DOCUMENTACAO_INCOMPLETA', { faltam })
			}

			/**
			 * Quem já tem correspondente ativo e disponível fica com ele (atribuído antes da fase 1D,
			 * ou redistribuído pelo admin). Quem saiu da equipe ou da fila é trocado, e a escolha é a
			 * mesma de uma negociação sem ninguém (decisão 6, revista na review interna de 24/09):
			 * mandar o processo a quem não vai olhar para ele é o que `EscolherCorrespondente` evita.
			 * "Disponível" é o filtro do próprio repositório, o mesmo que a escolha usa.
			 *
			 * Sem ninguém disponível, `SEM_CORRESPONDENTE_DISPONIVEL` sobe e a transação cai inteira:
			 * processo sem correspondente não aparece em fila nenhuma. A rota responde 409, e ninguém é
			 * avisado, nem administrador nem Gerente: sem evento, nenhuma regra de notificação roda
			 * (decidido em 24/09). O corretor tenta de novo quando houver alguém.
			 *
			 * Sem correspondente na negociação, fica o da pré-análise do cliente, aberta ou já encerrada (task 106.5,
			 * E-7): ele já analisou os documentos do onboarding. A mesma régua: ativo e disponível.
			 *
			 * A pré-análise é lida sem trava. A linha de quem fica é lida com `for share` (`segueNaFila`, a trava da
			 * escolha): a saída dele espera esta sinalização, ou chegou antes e ele não segue. Tudo antes do `INSERT` do
			 * processo, e o `usuario` antes da `pre_analise`, que só a abertura trava, por último (E-9).
			 */
			const daNegociacao = negociacao.correspondenteId?.value ?? null
			const atual =
				daNegociacao ??
				(await this.preAnalises.findDoCliente(negociacao.clienteId.value, transaction))?.correspondenteId ??
				null
			const atualSegue = atual !== null && (await segueNaFila(this.usuarios, atual, transaction))
			const escolhido = atualSegue
				? atual
				: (await this.escolherCorrespondente.execute({}, contexto)).correspondenteId

			const { id: processoId, preAnalise } = await this.abrirProcesso.naSinalizacao(
				negociacao.id.value,
				escolhido,
				contexto,
				atualSegue ? null : daNegociacao,
			)

			/** Relida depois da abertura: a linha já está travada por ela, e traz o correspondente que ficou. */
			const depois = await this.negociacoes.findById(negociacao.id.value, transaction)
			const correspondenteId = depois?.correspondenteId?.value ?? escolhido

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				// Atribuído por esta sinalização: o escolhido ficou, e não era quem já estava na negociação (o da
				// pré-análise reaproveitado também é atribuído: a negociação ganha dono aqui, e ele é avisado do processo).
				dados: {
					processoId,
					correspondenteId,
					atribuido: correspondenteId === escolhido && escolhido !== daNegociacao,
					preAnalise,
				},
			})

			return { processoId, correspondenteId }
		})
	}
}
