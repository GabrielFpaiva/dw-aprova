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
import { type SessaoDeIdentidade, SITUACOES_DA_IDENTIDADE } from '@identidade/entities'
import type { ApplicationErrors } from '@identidade/errors'
import {
	apagarNaDidit,
	arquivoRecusadoPeloStorage,
	montarPdfDoDocumento,
	resumoDaFalha,
} from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { reavaliarPreAnalise } from '@pre-analise/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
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
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AplicarDecisaoDaIdentidadeInputSchema = z.object({
	sessaoDidit: z.string().min(1),
	decisao: DecisaoFinalSchema,
})
export const AplicarDecisaoDaIdentidadeOutputSchema = z.object({ situacao: z.enum(SITUACOES_DA_IDENTIDADE) })

/** O documento que não se guarda: tentar de novo daria o mesmo erro (P8, J6). */
const SEM_DOCUMENTO = new Set([
	'DOCUMENTO_SEM_IMAGEM',
	'IMAGEM_DO_DOCUMENTO_INVALIDA',
	'IMAGEM_ACIMA_DO_TETO',
])
const NOME_DO_ARQUIVO = 'documento-de-identidade.pdf'

/**
 * A decisão final da Didit entra na jornada (task 29, frente 4). Chamado pela consulta do app e pelo aviso da Didit
 * (`ConsultarSessaoDeIdentidade`, `ReceberAvisoDaDidit`), que podem chegar juntos: a sessão travada decide uma vez, e
 * a segunda chamada só registra que repetiu (Review Focus 1).
 *
 * No aprovado, a foto do documento vira o `RG_CPF` da primeira leva (R9), baixada e gravada **antes** da transação
 * (rede fora do Postgres); o arquivo que não entrou (corrida ou jornada que já não esperava) sai do bucket. Imagem que
 * não baixa deixa tudo como estava (Review Focus 2): quem chamou tenta de novo. Aprovado sem a frente vira
 * `DOCUMENTO_NAO_CONFIRMADO` (P8), e o mesmo vale para o arquivo que o storage recusa (tamanho ou tipo) ou que passa
 * do limite vigente (revisão do plano, J6): tentar de novo daria o mesmo erro para sempre. A falha de rede ou de
 * configuração do storage é da DW, não do documento (J6 estreitado na revisão da #292): sobe, a decisão fica
 * `AGUARDANDO` e a sessão segue na Didit para a próxima tentativa.
 *
 * O autor da auditoria é o cliente na consulta do app (`ctx.clienteId`) e o sistema no aviso da Didit (`semPosse`).
 *
 * **A ordem das travas** (revisão do plano, J2): a sessão (só a identidade a trava), o cliente e depois a jornada,
 * como o `InformarRenda`, a revisão da pré-aprovação, a recusa e a conta. O cliente vai em `FOR NO KEY UPDATE`: espera
 * quem o trava, sem barrar o `KEY SHARE` da FK do `RG_CPF` que esta mesma transação grava.
 *
 * Depois do commit, a sessão é apagada na Didit. Falhou, fica para a rotina diária.
 *
 * O RG novo aguardando reavalia a pré-análise do correspondente que o cliente **já tem** (task 106.5, E-4; decisão do
 * consultor de 22/10): é o R4, o RG devolvido na pré-aprovação que volta pela identidade, e a pré-análise encerrada
 * reabre para o correspondente ver o documento novo. A primeira identidade do onboarding não a cria: ela nasce no
 * envio para a análise, quando o cliente mandou tudo. Roda por último (E-9: a `pre_analise` depois da jornada) e
 * antes do `auditar`; a troca vai aos `dados` (E-12).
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
		private readonly negociacoes: NegociacaoRepository,
		private readonly processosCaixa: ProcessoCaixaRepository,
		private readonly preAnalises: PreAnaliseRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly processosDoCorrespondente: ProcessosDoCorrespondente,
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

		const decidir = () =>
			this.withTransaction(ctx, async tx => {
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
						// pelo aviso da Didit não há cliente no contexto: o autor é o sistema (revisão da #292)
						semPosse: true,
					})
					return { situacao: sessao.situacao, aplicada: false }
				}
				const clienteId = sessao.clienteId.value
				await this.clientes.travarSemChave(clienteId, tx)
				const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
				const anda = resultado !== 'EXPIRADA' && jornada?.aguardaIdentidade === true
				const rgNovo = anda && resultado === 'CONFIRMADO' && documento !== null
				if (anda && jornada) {
					if (rgNovo && documento) {
						documento.confirmarEnvio()
						await this.documentos.save(documento, tx)
					}
					jornada.identidadeDecidida(resultado === 'CONFIRMADO')
					await this.jornadas.save(jornada, tx)
				}
				const preAnalise = rgNovo ? await this.reavaliarAPreAnaliseQueExiste(clienteId, tx) : undefined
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
						...(preAnalise && { preAnalise }),
					},
					semPosse: true,
				})
				return { situacao: sessao.situacao, aplicada: true }
			})

		/**
		 * O arquivo que não virou documento não fica no bucket: a corrida perdida, a jornada que já não esperava e a
		 * transação que falhou (revisão da #292). Sem linha em `documento`, ninguém o acharia, nem um pedido do titular.
		 */
		let decisao: Awaited<ReturnType<typeof decidir>>
		try {
			decisao = await decidir()
		} catch (erro) {
			if (documento) await this.removerArquivo(documento.chave)
			throw erro
		}
		const { situacao, aplicada } = decisao
		if (documento && documento.situacao === SituacaoDocumento.ENVIANDO)
			await this.removerArquivo(documento.chave)
		if (aplicada) await this.apagarDaDidit(lida, ctx)
		return { situacao }
	}

	/**
	 * Baixa o documento, monta o PDF e o grava no bucket. `null` quando não há documento que se guarde: sem a frente
	 * (P8), imagem que não é PNG nem JPEG, imagem acima do teto da Didit, PDF acima do limite vigente ou o arquivo
	 * recusado pelo storage (J6). A falha
	 * da Didit ou do storage por outro motivo (rede, configuração) sobe, e quem chamou tenta de novo.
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
			// só a recusa do próprio arquivo fecha a decisão; o resto (rede, configuração) sobe e fica AGUARDANDO
			if (!arquivoRecusadoPeloStorage(enviado.error)) throw enviado.error
			console.error(
				`[identidade] o storage recusou o documento da Didit (${resumoDaFalha(enviado.error)}): a identidade fica DOCUMENTO_NAO_CONFIRMADO\n${erroParaOLog(enviado.error)}`,
			)
			return null
		}
		return documento
	}

	/**
	 * Reavalia só a pré-análise que já existe (ver a doc da classe): sem linha, nada, e a trilha não leva a troca. A
	 * leitura sem trava vem depois da jornada travada, que o envio para a análise também trava: a linha que o envio
	 * cria não aparece no meio.
	 */
	private async reavaliarAPreAnaliseQueExiste(
		clienteId: string,
		tx: Transaction,
	): Promise<{ correspondenteAntes: string | null; correspondenteDepois: string | null } | undefined> {
		if ((await this.preAnalises.findDoCliente(clienteId, tx)) === null) return undefined
		const { correspondenteAntes, correspondenteDepois } = await reavaliarPreAnalise(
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
		return { correspondenteAntes, correspondenteDepois }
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

	/** A sessão e o User do cliente (`apagarNaDidit`); o que falhar, a rotina diária repete. */
	private async apagarDaDidit(lida: SessaoDeIdentidade, ctx: ExecutionContext): Promise<void> {
		const sessaoDidit = lida.sessaoDidit
		const apagou = await tryCatchAsync(() =>
			apagarNaDidit(this.provaDeVida, { sessaoDidit, clienteId: lida.clienteId.value }),
		)
		if (apagou.error) return // a rotina diária tenta de novo (PR D)
		await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findBySessaoDiditForUpdate(sessaoDidit, tx)
			if (!sessao) return
			sessao.marcarApagada(new Date())
			await this.sessoes.save(sessao, tx)
		})
	}
}
