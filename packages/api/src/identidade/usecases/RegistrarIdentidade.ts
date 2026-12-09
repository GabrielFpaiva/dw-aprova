import { randomUUID } from 'node:crypto'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import {
	arquivoRecusadoPeloStorage,
	BYTES_DA_FOTO_DO_DOCUMENTO,
	type ImagensDoDocumento,
	logDaDecisaoQueNaoEntrou,
	montarPdfDoDocumento,
	resumoDaFalha,
} from '@identidade/objects'
import type { ApplicationErrors as ErrosDaIdentificacao } from '@identificacao/errors'
import { AceiteSchema, TERMOS_DO_ROSTO } from '@identificacao/objects'
import type {
	ApplicationErrors as ErrosDaJornada,
	DomainErrors as ErrosDoDominioDaJornada,
} from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { reavaliarPreAnalise, type TrocaNaTrilha, trocaNaTrilha } from '@pre-analise/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import type { AuthErrors } from '@shared/auth'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { type ProvaDeVidaErrors, ProvaDeVidaProvider } from '@shared/provaDeVida'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BYTES_POR_MB } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const SITUACOES_DA_IDENTIDADE = [
	'CONFIRMADO',
	'ROSTO_NAO_CONFIRMADO',
	'DOCUMENTO_NAO_CONFIRMADO',
] as const
export type SituacaoDaIdentidade = (typeof SITUACOES_DA_IDENTIDADE)[number]

const nota = z.number().min(0).max(1)
const foto = z.base64().max(Math.ceil(BYTES_DA_FOTO_DO_DOCUMENTO / 3) * 4)

export const RegistrarIdentidadeInputSchema = z.object({
	consentimento: AceiteSchema,
	/** O que o celular decidiu. `DOCUMENTO_NAO_CONFIRMADO` é só da API (o arquivo que não se guarda). */
	resultado: z.enum(['CONFIRMADO', 'ROSTO_NAO_CONFIRMADO']),
	scores: z.object({ similaridade: nota, antispoof: nota, liveness: nota }),
	/** As fotos do documento em base64 (JPEG do app; PNG também entra). A selfie nunca vem. */
	frente: foto,
	verso: foto,
})
export const RegistrarIdentidadeOutputSchema = z.object({ situacao: z.enum(SITUACOES_DA_IDENTIDADE) })

const NOME_DO_ARQUIVO = 'documento-de-identidade.pdf'

/**
 * A identidade conferida no celular do cliente (task 29, frente 4; spec de 17/11): o app acha o rosto no documento,
 * confere a selfie (piscada, antispoof, liveness) e compara os rostos com a Human, e manda aqui o resultado, as notas e
 * as fotos do documento. **A decisão é do aparelho** (D-2 da spec, risco aceito): a API não confere de novo. A selfie
 * não chega aqui.
 *
 * No confirmado, a frente e o verso viram o PDF do `RG_CPF` da primeira leva (R9), gravado **antes** da transação
 * (rede fora do Postgres); o arquivo que não entrou (a jornada que já não esperava, a transação que falhou) sai do
 * bucket. Imagem que não é PNG nem JPEG, PDF acima do limite vigente e a recusa do próprio arquivo pelo storage fecham
 * como `DOCUMENTO_NAO_CONFIRMADO` (J6): tentar de novo daria o mesmo erro. A falha de rede ou de configuração do
 * storage é da DW: sobe, e nada muda.
 *
 * **A ordem das travas** (revisão do plano, J2): o cliente e depois a jornada, como o `InformarRenda`, a revisão da
 * pré-aprovação, a recusa e a conta. O cliente vai em `FOR NO KEY UPDATE` (`travarSemChave`): espera quem o trava, sem
 * barrar o `KEY SHARE` da FK do `RG_CPF` que esta mesma transação grava. Duas chamadas juntas: a segunda espera a
 * primeira, encontra a jornada que já não espera a identidade e recebe `TRANSICAO_INVALIDA`.
 *
 * O RG novo aguardando reavalia a pré-análise do correspondente que o cliente **já tem** (task 106.5, E-4): é o R4, o
 * RG devolvido na pré-aprovação que volta pela identidade. A primeira identidade do onboarding não a cria.
 *
 * A auditoria leva o resultado, as notas e a versão do consentimento (a prova do aceite do rosto, R6): é por elas que
 * os limiares do app se ajustam. Nunca a imagem nem o CPF.
 */
@injectable()
export class RegistrarIdentidade extends Handler<
	typeof RegistrarIdentidadeInputSchema,
	typeof RegistrarIdentidadeOutputSchema
> {
	readonly name = 'registrar_identidade'
	readonly auditoria = 'registra'
	/** O cliente do app, sem conta da equipe: quem confere é o `clienteId` do token, no `handle`. */
	override readonly publico = true
	readonly inputSchema = RegistrarIdentidadeInputSchema
	readonly outputSchema = RegistrarIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly documentos: DocumentoRepository,
		private readonly storage: DocumentoStorage,
		private readonly negociacoes: NegociacaoRepository,
		private readonly processosCaixa: ProcessoCaixaRepository,
		private readonly preAnalises: PreAnaliseRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly processosDoCorrespondente: ProcessosDoCorrespondente,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		if (!this.provaDeVida.configurado) throw new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_NAO_CONFIGURADA')
		if (!TERMOS_DO_ROSTO.includes(input.consentimento.versao)) {
			throw new BaseError<ErrosDaIdentificacao>('TERMOS_DESATUALIZADOS')
		}

		let resultado: SituacaoDaIdentidade = input.resultado
		let documento: Documento | null = null
		if (resultado === 'CONFIRMADO') {
			const imagens = {
				frente: Buffer.from(input.frente, 'base64'),
				verso: Buffer.from(input.verso, 'base64'),
			}
			documento = await this.guardarDocumento(clienteId, imagens, ctx)
			if (!documento) resultado = 'DOCUMENTO_NAO_CONFIRMADO'
		}

		const decidir = () =>
			this.withTransaction(ctx, async tx => {
				await this.clientes.travarSemChave(clienteId, tx)
				const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
				if (!jornada) throw new BaseError<ErrosDaJornada>('JORNADA_NAO_ENCONTRADA')
				if (!jornada.aguardaIdentidade) {
					throw new BaseError<ErrosDoDominioDaJornada>('TRANSICAO_INVALIDA', { estado: jornada.estado })
				}
				if (documento) {
					documento.confirmarEnvio()
					await this.documentos.save(documento, tx)
				}
				jornada.identidadeDecidida(resultado === 'CONFIRMADO')
				await this.jornadas.save(jornada, tx)
				const preAnalise = documento ? await this.reavaliarAPreAnaliseQueExiste(clienteId, tx) : undefined
				await this.auditar(tx, ctx, {
					entidade: 'prova_de_vida',
					entidadeId: randomUUID(),
					clienteId,
					dados: {
						resultado,
						scores: input.scores,
						consentimentoVersao: input.consentimento.versao,
						documentoId:
							documento?.situacao === SituacaoDocumento.AGUARDANDO_REVISAO ? documento.id.value : null,
						...(preAnalise && { preAnalise }),
					},
				})
				return { situacao: resultado }
			})

		/**
		 * O arquivo que não virou documento não fica no bucket (revisão da #292): sem linha em `documento`, ninguém o
		 * acharia, nem um pedido do titular.
		 */
		try {
			return await decidir()
		} catch (erro) {
			if (documento) await this.removerArquivo(documento.chave)
			throw erro
		}
	}

	/**
	 * Monta o PDF e o grava no bucket. `null` quando não há documento que se guarde: imagem que não é PNG nem JPEG, PDF
	 * acima do limite vigente ou o arquivo recusado pelo storage (J6). A falha do storage por outro motivo (rede,
	 * configuração) sobe, com a linha no log.
	 */
	private async guardarDocumento(
		clienteId: string,
		imagens: ImagensDoDocumento,
		ctx: ExecutionContext,
	): Promise<Documento | null> {
		const pdf = await tryCatchAsync(() => montarPdfDoDocumento(imagens))
		if (pdf.data === null) {
			if (!(pdf.error instanceof BaseError && pdf.error.code === 'IMAGEM_DO_DOCUMENTO_INVALIDA'))
				throw pdf.error
			return null
		}

		const limiteMb = await limiteDeArquivoVigenteMb(ctx.tx)
		if (pdf.data.byteLength > limiteMb * BYTES_POR_MB) {
			console.error(
				`[identidade] o documento do celular passa do limite de ${limiteMb} MB (${pdf.data.byteLength} bytes): a identidade fica DOCUMENTO_NAO_CONFIRMADO`,
			)
			return null
		}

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
			if (arquivoRecusadoPeloStorage(enviado.error)) {
				console.error(
					`[identidade] o storage recusou o documento do celular (${resumoDaFalha(enviado.error)}): a identidade fica DOCUMENTO_NAO_CONFIRMADO\n${erroParaOLog(enviado.error)}`,
				)
				return null
			}
			console.error(`${logDaDecisaoQueNaoEntrou(enviado.error)}\n${erroParaOLog(enviado.error)}`)
			throw enviado.error
		}
		return documento
	}

	/**
	 * Reavalia só a pré-análise que já existe: sem linha, nada, e a trilha não leva a troca. A leitura sem trava vem
	 * depois da jornada travada, que o envio para a análise também trava: a linha que o envio cria não aparece no meio.
	 */
	private async reavaliarAPreAnaliseQueExiste(
		clienteId: string,
		tx: Transaction,
	): Promise<TrocaNaTrilha | undefined> {
		if ((await this.preAnalises.findDoCliente(clienteId, tx)) === null) return undefined
		const troca = await reavaliarPreAnalise(
			{
				documentos: this.documentos,
				negociacoes: this.negociacoes,
				processosCaixa: this.processosCaixa,
				jornadas: this.jornadas,
				preAnalises: this.preAnalises,
				usuarios: this.usuarios,
				processosDoCorrespondente: this.processosDoCorrespondente,
			},
			clienteId,
			tx,
		)
		return trocaNaTrilha(troca)
	}

	/** Apaga o arquivo que não virou documento. Falhou: o log leva a chave (não é dado pessoal) para limpar à mão. */
	private async removerArquivo(chave: string): Promise<void> {
		const removido = await tryCatchAsync(() => this.storage.remove(chave))
		if (removido.error) {
			console.error(
				`[identidade] o documento ${chave} ficou no bucket sem linha em documento: apagar à mão\n${erroParaOLog(removido.error)}`,
			)
		}
	}
}
