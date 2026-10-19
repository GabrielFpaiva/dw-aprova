// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { type SessaoDeIdentidade, SITUACOES_DA_IDENTIDADE } from '@identidade/entities'
import type { ApplicationErrors } from '@identidade/errors'
import { falhaPermanenteDoStorage, montarPdfDoDocumento } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DecisaoFinalSchema, ProvaDeVidaProvider, type ResultadoDaIdentidade } from '@shared/provaDeVida'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BYTES_POR_MB } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AplicarDecisaoDaIdentidadeInputSchema = z.object({
	sessaoDidit: z.string().min(1),
	decisao: DecisaoFinalSchema,
})
export const AplicarDecisaoDaIdentidadeOutputSchema = z.object({ situacao: z.enum(SITUACOES_DA_IDENTIDADE) })

const SEM_DOCUMENTO = new Set(['DOCUMENTO_SEM_IMAGEM', 'IMAGEM_DO_DOCUMENTO_INVALIDA'])
const NOME_DO_ARQUIVO = 'documento-de-identidade.pdf'

/**
 * A decisão final da Didit entra na jornada (task 29, frente 4). Chamado pela consulta do app e pelo aviso da Didit
 * (`ConsultarSessaoDeIdentidade`, `ReceberAvisoDaDidit`), que podem chegar juntos: a sessão travada decide uma vez, e
 * a segunda chamada só registra que repetiu (Review Focus 1).
 *
 * No aprovado, a foto do documento vira o `RG_CPF` da primeira leva (R9), baixada e gravada **antes** da transação
 * (rede fora do Postgres); o arquivo que não entrou (corrida ou jornada que já não esperava) sai do bucket. Imagem que
 * não baixa deixa tudo como estava (Review Focus 2): quem chamou tenta de novo. Aprovado sem a frente vira
 * `DOCUMENTO_NAO_CONFIRMADO` (P8), e o mesmo vale para o documento que o storage recusa de vez, ou que passa do
 * limite vigente (revisão do plano, J6): tentar de novo daria o mesmo erro para sempre.
 *
 * **A ordem das travas** (revisão do plano, J2): a sessão (só a identidade a trava), o cliente e depois a jornada,
 * como o `InformarRenda`, a revisão da pré-aprovação, a recusa e a conta. O cliente vai em `FOR NO KEY UPDATE`: espera
 * quem o trava, sem barrar o `KEY SHARE` da FK do `RG_CPF` que esta mesma transação grava.
 *
 * Depois do commit, a sessão é apagada na Didit. Falhou, fica para a rotina diária.
 */
@injectable()
export class AplicarDecisaoDaIdentidade extends Handler<
	typeof AplicarDecisaoDaIdentidadeInputSchema,
	typeof AplicarDecisaoDaIdentidadeOutputSchema
> {
	readonly name = 'aplicar_decisao_da_identidade'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = AplicarDecisaoDaIdentidadeInputSchema
	readonly outputSchema = AplicarDecisaoDaIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly documentos: DocumentoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lida = await this.sessoes.findBySessaoDidit(input.sessaoDidit, ctx.tx)
		if (!lida) throw new BaseError<ApplicationErrors>('SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')

		let resultado: ResultadoDaIdentidade = input.decisao.resultado
		let documento: Documento | null = null
		if (resultado === 'CONFIRMADO' && !lida.decidida) {
			const copia = await this.copiarDocumento(lida, ctx)
			if (copia) documento = copia
			else resultado = 'DOCUMENTO_NAO_CONFIRMADO'
		}

		const { situacao, aplicada } = await this.withTransaction(ctx, async tx => {
			const sessao = (await this.sessoes.findBySessaoDiditForUpdate(
				input.sessaoDidit,
				tx,
			)) as SessaoDeIdentidade
			if (sessao.decidida) {
				await this.auditar(tx, ctx, {
					entidade: 'prova_de_vida',
					entidadeId: sessao.id.value,
					clienteId: sessao.clienteId.value,
					dados: { resultado: sessao.situacao, repetida: true, documentoId: null },
				})
				return { situacao: sessao.situacao, aplicada: false }
			}
			const clienteId = sessao.clienteId.value
			await this.clientes.travarSemChave(clienteId, tx)
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			const anda = resultado !== 'EXPIRADA' && jornada?.aguardaIdentidade === true
			if (anda && jornada) {
				if (resultado === 'CONFIRMADO' && documento) {
					documento.confirmarEnvio()
					await this.documentos.save(documento, tx)
				}
				jornada.identidadeDecidida(resultado === 'CONFIRMADO')
				await this.jornadas.save(jornada, tx)
			}
			sessao.decidir({ ...input.decisao, resultado }, new Date())
			await this.sessoes.save(sessao, tx)
			await this.auditar(tx, ctx, {
				entidade: 'prova_de_vida',
				entidadeId: sessao.id.value,
				clienteId,
				dados: {
					resultado,
					repetida: false,
					documentoId:
						documento?.situacao === SituacaoDocumento.AGUARDANDO_REVISAO ? documento.id.value : null,
				},
			})
			return { situacao: sessao.situacao, aplicada: true }
		})

		// o arquivo que não virou documento (corrida perdida, ou jornada que já não esperava) não fica no bucket
		if (documento && documento.situacao === SituacaoDocumento.ENVIANDO) {
			const chave = documento.chave
			await tryCatchAsync(() => this.storage.remove(chave))
		}
		if (aplicada) await this.apagarNaDidit(input.sessaoDidit, ctx)
		return { situacao }
	}

	/**
	 * Baixa o documento, monta o PDF e o grava no bucket. `null` quando não há documento que se guarde: sem a frente
	 * (P8), imagem que não é PNG nem JPEG, PDF acima do limite vigente ou recusa do storage que não passa sozinha (J6).
	 * A falha passageira (a Didit ou o storage fora do ar) sobe, e quem chamou tenta de novo.
	 */
	private async copiarDocumento(
		sessao: SessaoDeIdentidade,
		ctx: ExecutionContext,
	): Promise<Documento | null> {
		const pdf = await tryCatchAsync(async () =>
			montarPdfDoDocumento(await this.provaDeVida.baixarDocumento(sessao.sessaoDidit)),
		)
		if (pdf.data === null) {
			if (!(pdf.error instanceof BaseError && SEM_DOCUMENTO.has(pdf.error.code))) throw pdf.error
			return null
		}

		const limiteMb = await limiteDeArquivoVigenteMb(ctx.tx)
		if (pdf.data.byteLength > limiteMb * BYTES_POR_MB) {
			console.error(
				`[identidade] o documento da Didit passa do limite de ${limiteMb} MB (${pdf.data.byteLength} bytes): a identidade fica DOCUMENTO_NAO_CONFIRMADO`,
			)
			return null
		}

		const clienteId = sessao.clienteId.value
		const tentativa =
			(await this.documentos.ultimaTentativa(clienteId, TipoDocumento.RG_CPF, null, ctx.tx)) + 1
		const documento = Documento.criar({
			clienteId,
			negociacaoId: null,
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.APP,
			nomeArquivo: NOME_DO_ARQUIVO,
			contentType: 'application/pdf',
			tamanhoBytes: pdf.data.byteLength,
			anexadoPor: null,
			tentativa,
		})
		const enviado = await tryCatchAsync(() =>
			this.storage.enviar(documento.chave, pdf.data, 'application/pdf'),
		)
		if (enviado.error) {
			if (!falhaPermanenteDoStorage(enviado.error)) throw enviado.error
			const { status } = ((enviado.error as BaseError<string>).details ?? {}) as { status?: unknown }
			console.error(
				`[identidade] o storage recusou o documento da Didit (${(enviado.error as BaseError<string>).code}, status ${String(status ?? '-')}): a identidade fica DOCUMENTO_NAO_CONFIRMADO\n${erroParaOLog(enviado.error)}`,
			)
			return null
		}
		return documento
	}

	private async apagarNaDidit(sessaoDidit: string, ctx: ExecutionContext): Promise<void> {
		const apagou = await tryCatchAsync(() => this.provaDeVida.apagarSessao(sessaoDidit))
		if (apagou.error) return // a rotina diária tenta de novo (PR D)
		await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findBySessaoDiditForUpdate(sessaoDidit, tx)
			if (!sessao) return
			sessao.marcarApagada(new Date())
			await this.sessoes.save(sessao, tx)
		})
	}
}
