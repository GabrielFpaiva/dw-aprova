// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
import { aceitaAnexo, alcancaParaAnexar, type ContextoDoDocumento } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { ArquivoDocumentoSchema } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { exigirDentroDoLimite } from './exigirDentroDoLimite'

/** O mesmo 2 de `exigencias('PRIMEIRA', FORMAL)`. */
const VAGAS_DE_CONTRACHEQUE = 2

export const IniciarAnexoInputSchema = ArquivoDocumentoSchema.extend({
	negociacaoId: z.uuid(),
	tipo: z.enum(TipoDocumento),
})
export const IniciarAnexoOutputSchema = z.object({
	documentoId: z.string(),
	uploadUrl: z.string(),
	expiresAt: z.date(),
})

/**
 * Primeiro dos dois passos do anexo — ver a nota completa em `ConfirmarAnexo.ts`.
 *
 * Insere a linha em `ENVIANDO` e devolve a URL assinada de envio; o arquivo vai direto ao
 * storage, sem passar por aqui de novo.
 */
@injectable()
export class IniciarAnexo extends Handler<typeof IniciarAnexoInputSchema, typeof IniciarAnexoOutputSchema> {
	readonly name = 'iniciar_anexo'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = IniciarAnexoInputSchema
	readonly outputSchema = IniciarAnexoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const documento = await this.withTransaction(ctx, async transaction => {
			await exigirDentroDoLimite(input.tamanhoBytes, transaction)
			/**
			 * Ainda não existe documento — o que existe é a negociação. É a mesma pergunta que
			 * `carregarNoAlcance` faz para um documento já existente, feita aqui direto pela
			 * negociação: não dá para carregar, pelo id, um documento que ainda não nasceu.
			 */
			// travada: o alcance depende de a negociação estar viva, e o encerramento trava a mesma linha
			const negociacao = await this.negociacoes.findByIdTravada(input.negociacaoId, transaction)
			if (!negociacao) {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', {
					negociacaoId: input.negociacaoId,
				})
			}

			/**
			 * `alcanca` só olha `corretorDaCarteiraId` quando não há negociação, e aqui sempre
			 * há — `Negociacao.corretorId` não é nulável. Resolvemos mesmo assim, pelo mesmo
			 * caminho de `carregarNoAlcance` (`cliente.corretorId`), para os dois nunca lerem a
			 * carteira de dois jeitos diferentes se essa regra mudar.
			 */
			const cliente = await this.clientes.findById(negociacao.clienteId.value, transaction)

			const contexto: ContextoDoDocumento = {
				clienteId: negociacao.clienteId.value,
				acessoDoCorretorAte: negociacao.acessoCorretorAte,
				corretorDaNegociacaoId: negociacao.corretorId.value,
				correspondenteDaNegociacaoId: negociacao.correspondenteId?.value ?? null,
				corretorDaCarteiraId: cliente?.corretorId?.value ?? null,
				// Anexar parte sempre de uma negociação: o do onboarding não se aplica.
				corretorDoClienteId: null,
				correspondenteDoClienteId: null,
				correspondenteDaPreAnaliseId: null,
				// Fixo em `false` até a task da concessão construir o repositório de concessões.
				temConcessaoViva: false,
			}

			/**
			 * `DOCUMENTO_NAO_ENCONTRADO`, não 403 — mesmo raciocínio do `carregarNoAlcance` de
			 * `interesse`: responder "não autorizado" confirmaria a um corretor estranho que
			 * aquela negociação existe.
			 *
			 * E também `DOCUMENTO_NAO_ENCONTRADO` para `PRAZO_EXPIRADO`, sem distinguir os dois
			 * — de propósito, não por descuido. Anexar é escrita, não leitura: não existe aqui
			 * o "Pedir ao admin" que a tela B09 oferece para documento já enviado, e uma
			 * negociação encerrada com o prazo de acesso vencido não deveria ganhar anexo novo. Falhar
			 * fechado é a escolha certa neste caminho.
			 */
			// o Gerente lê toda negociação, mas só anexa na viva (review da #201)
			if (!alcancaParaAnexar(usuario, contexto)) {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', {
					negociacaoId: input.negociacaoId,
				})
			}

			/** O que a regra das levas pede (FGTS e certidões inclusos, task 105), mais a carteira de trabalho. */
			if (!aceitaAnexo(input.tipo)) {
				throw new BaseError<ApplicationErrors>('TIPO_NAO_EXIGIDO', { tipo: input.tipo })
			}

			/**
			 * O contracheque tem duas vagas e sai do índice único: quem decide é `contrachequeParaRetomar`,
			 * que só devolve o envio do mesmo arquivo, e abandona o envio preso de outro arquivo quando
			 * ele é o que lotaria as vagas (anexo B, item 5). O abandono abaixo é o dos tipos de uma vaga.
			 */
			const existente =
				input.tipo === TipoDocumento.CONTRACHEQUE
					? await this.contrachequeParaRetomar(
							negociacao.id.value,
							negociacao.clienteId.value,
							input,
							transaction,
							ctx,
						)
					: await this.documentos.findVivoDoTipo(
							negociacao.clienteId.value,
							input.tipo,
							negociacao.id.value,
							transaction,
						)
			const mesmoPedido =
				existente?.situacao === SituacaoDocumento.ENVIANDO &&
				existente.nomeArquivo === input.nomeArquivo &&
				existente.contentType === input.contentType &&
				existente.tamanhoBytes === input.tamanhoBytes
			if (existente?.situacao === SituacaoDocumento.ENVIANDO && !mesmoPedido) {
				/**
				 * Um envio que não terminou não prende o tipo: outro arquivo abandona o preso e segue
				 * (review do Codex na #103 — o B08 manda anexar, e a B09 tem de conseguir). É a mesma
				 * saída que a rotina de recolhimento daria, só que agora, porque o corretor está aqui.
				 */
				existente.abandonar()
				await this.documentos.save(existente, transaction)
				await this.auditar(transaction, ctx, {
					entidade: 'documento',
					entidadeId: existente.id.value,
					clienteId: existente.clienteId.value,
					dados: { tipo: existente.tipo, situacao: existente.situacao, retomada: false },
				})
			} else if (existente) {
				// Retoma a mesma intenção. A URL não permite sobrescrever objeto já enviado.
				if (!mesmoPedido) {
					throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', {
						tipo: input.tipo,
						documentoId: existente.id.value,
					})
				}
				// Retomada não muda estado, mas é um pedido de URL de envio: fica registrada, marcada.
				await this.auditar(transaction, ctx, {
					entidade: 'documento',
					entidadeId: existente.id.value,
					clienteId: existente.clienteId.value,
					dados: { tipo: existente.tipo, situacao: existente.situacao, retomada: true },
				})
				return existente
			}

			const tentativa =
				(await this.documentos.ultimaTentativa(
					negociacao.clienteId.value,
					input.tipo,
					negociacao.id.value,
					transaction,
				)) + 1

			const documento = Documento.criar({
				clienteId: negociacao.clienteId.value,
				negociacaoId: negociacao.id.value,
				tipo: input.tipo,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: input.nomeArquivo,
				contentType: input.contentType,
				tamanhoBytes: input.tamanhoBytes,
				anexadoPor: usuario.id,
				tentativa,
			})

			/**
			 * `ultimaTentativa` acima não decide corrida: dois envios do mesmo tipo, na mesma
			 * negociação, podem ler o mesmo número antes de qualquer um gravar. Quem arbitra é
			 * o índice único parcial — a derrota vira erro de negócio, não um 500.
			 */
			try {
				await this.documentos.save(documento, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.DOCUMENTO_TIPO_VIVO_UNICO)) {
					throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', { tipo: input.tipo })
				}
				throw erro
			}

			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: { tipo: documento.tipo, situacao: documento.situacao, retomada: false },
			})

			return documento
		})

		// Assinar fora da transação; uma falha pode ser retomada pelo mesmo pedido.
		const { url, expiresAt } = await this.storage.signedUploadUrl(documento.chave)

		return { documentoId: documento.id.value, uploadUrl: url, expiresAt }
	}

	/**
	 * O contracheque tem duas vagas por negociação (a primeira leva de renda formal pede dois) e está
	 * fora do índice `documento_tipo_vivo_unico`, então quem barra o duplo clique e o terceiro é este
	 * passo. A trava da negociação serializa dois anexos simultâneos: o segundo só conta depois que o
	 * primeiro gravou. Devolve o contracheque em envio com o mesmo arquivo, para retomar; recusa com
	 * as duas vagas ocupadas; senão, `null` e nasce um novo.
	 */
	private async contrachequeParaRetomar(
		negociacaoId: string,
		clienteId: string,
		input: this['input'],
		transaction: Transaction,
		ctx: ExecutionContext,
	): Promise<Documento | null> {
		await this.negociacoes.findByIdTravada(negociacaoId, transaction)
		let vivos = (await this.documentos.findDoCliente(clienteId, transaction)).filter(
			d => d.tipo === TipoDocumento.CONTRACHEQUE && d.negociacaoId?.value === negociacaoId && d.estaVivo,
		)
		const emEnvio = vivos.find(
			d =>
				d.situacao === SituacaoDocumento.ENVIANDO &&
				d.nomeArquivo === input.nomeArquivo &&
				d.contentType === input.contentType &&
				d.tamanhoBytes === input.tamanhoBytes,
		)
		if (emEnvio) return emEnvio
		/**
		 * Vagas cheias com um envio que não terminou: o preso é de outro arquivo (o mesmo teria sido
		 * retomado acima), e o corretor está aqui anexando de novo. Abandona e conta outra vez, como a
		 * rotina de recolhimento faria depois. Com vaga livre, o envio em curso fica: podem ser os dois
		 * contracheques subindo juntos.
		 *
		 * Só o necessário para abrir uma vaga, do mais antigo para o mais novo (review da #133): com as
		 * duas vagas em envio (duas abas), abandonar as duas matava um upload que ainda podia terminar,
		 * e o confirmar dele falharia.
		 */
		const sobra = vivos.length - VAGAS_DE_CONTRACHEQUE + 1
		if (sobra > 0) {
			// O repositório lista do mais novo para o mais antigo; o `reverse` desempata o mesmo instante.
			const presos = vivos
				.filter(d => d.situacao === SituacaoDocumento.ENVIANDO)
				.reverse()
				.sort((a, b) => a.enviadoEm.getTime() - b.enviadoEm.getTime())
				.slice(0, sobra)
			for (const preso of presos) {
				preso.abandonar()
				await this.documentos.save(preso, transaction)
				await this.auditar(transaction, ctx, {
					entidade: 'documento',
					entidadeId: preso.id.value,
					clienteId: preso.clienteId.value,
					dados: { tipo: preso.tipo, situacao: preso.situacao, retomada: false },
				})
			}
			vivos = vivos.filter(d => d.estaVivo)
		}
		if (vivos.length >= VAGAS_DE_CONTRACHEQUE) {
			throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', {
				tipo: input.tipo,
				documentoId: vivos[0]?.id.value,
			})
		}
		return null
	}
}
