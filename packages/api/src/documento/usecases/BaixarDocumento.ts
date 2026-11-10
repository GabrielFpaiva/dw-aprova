// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { AcaoDocumento, FinalidadeDownload } from '@documento/enums'
import type { ApplicationErrors, DomainErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	AcessoDocumentoRepository,
	DocumentoRepository,
	EventoDocumentoRepository,
} from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { Marca } from '@shared/pdf'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Carimbador } from '@shared/pdf'
import type { StorageErrors } from '@shared/storage'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './carregarNoAlcance'

export const BaixarDocumentoInputSchema = z.object({
	id: z.uuid(),
	finalidade: z.enum(FinalidadeDownload),
	descricao: z.string().trim().optional(),
})

export const BaixarDocumentoOutputSchema = z.object({
	bytes: z.instanceof(Uint8Array),
	nomeArquivo: z.string(),
	contentType: z.string(),
})

/** `foto.jpg` vira `foto.pdf`; sem extensão, só acrescenta — o carimbo sempre sai em PDF. */
function trocarExtensaoParaPdf(nomeArquivo: string): string {
	return `${nomeArquivo.replace(/\.[^./]+$/, '')}.pdf`
}

/**
 * A tela C07: o correspondente baixa o documento do cliente para mandar à Caixa, e o arquivo
 * sai do ambiente controlado carimbado com quem levou.
 *
 * A ordem importa e não é livre:
 *
 * 1. autoriza — `PRAZO_EXPIRADO` vira `ACESSO_AO_DOCUMENTO_EXPIRADO`, `FORA_DE_ESCOPO` vira
 *    `DOCUMENTO_NAO_ENCONTRADO`, o mesmo raciocínio de `ObterDocumento`;
 * 2. valida a finalidade — `OUTRO` sem `descricao` deixaria a auditoria sem o que ler;
 * 3. busca os bytes no storage, fora de transação: é uma chamada HTTP, e presa a uma
 *    transação ela prenderia uma conexão do Postgres pela duração de uma rede externa —
 *    ver a nota igual em `ConfirmarAnexo`. `ARQUIVO_NAO_ENCONTRADO` do storage vira
 *    `ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO` daqui, em vez de estourar como 500;
 * 4. registra o evento numa transação curta — só o insert de auditoria mora nela — e guarda
 *    o `id` gerado;
 * 5. carimba em memória, usando esse `id` como `Marca.registroId`;
 * 6. devolve os bytes carimbados.
 *
 * Buscar antes de registrar é de propósito: se o storage falhar, nenhuma linha de auditoria
 * nasce para um download que não aconteceu, e a tela do Gerente não mostra uma entrega
 * que não existiu. Falhar depois do commit — ao carimbar — é uma janela bem mais estreita, e
 * é CPU local, não rede.
 *
 * `Marca` não carrega CPF: a tabela `usuario` não tem essa coluna — CPF é de `cliente`, não
 * de quem baixa. `registroId` resolve a mesma pergunta que um CPF mascarado resolveria: um
 * arquivo vazado aponta para a linha de `evento_documento` que diz quem baixou, quando e
 * para que finalidade.
 */
@injectable()
export class BaixarDocumento extends Handler<
	typeof BaixarDocumentoInputSchema,
	typeof BaixarDocumentoOutputSchema
> {
	readonly name = 'baixar_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = BaixarDocumentoInputSchema
	readonly outputSchema = BaixarDocumentoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly eventos: EventoDocumentoRepository,
		private readonly storage: DocumentoStorage,
		private readonly carimbador: Carimbador,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		// 1. autoriza
		const { documento, motivo } = await carregarNoAlcance(
			this.documentos,
			this.negociacoes,
			this.clientes,
			this.acessos,
			this.preAnalises,
			input.id,
			usuario,
			ctx.tx,
		)
		if (!motivo.alcanca) {
			throw new BaseError<ApplicationErrors>('ACESSO_AO_DOCUMENTO_EXPIRADO', { id: input.id })
		}

		// 2. valida a finalidade
		if (input.finalidade === FinalidadeDownload.OUTRO && !input.descricao) {
			throw new BaseError<DomainErrors>('FINALIDADE_EXIGE_DESCRICAO', { id: input.id })
		}

		// 3. busca os bytes — chamada de rede ao storage, fora de qualquer transação
		const resultado = await tryCatchAsync(() => this.storage.baixar(documento.chave))

		/**
		 * `ARQUIVO_NAO_ENCONTRADO` do storage vira erro deste módulo, e não `ERRO_INESPERADO`:
		 * `SupabaseDocumentoStorage.erroDe` mantém esse código separado de
		 * `FALHA_NO_ARMAZENAMENTO` exatamente para o chamador poder dizer "o documento não
		 * está mais aqui" em vez de "falha ao abrir" — o mesmo raciocínio, e o mesmo idioma,
		 * de `ConfirmarAnexo`. Nomeado pelo que aconteceu do lado de quem chamou (o arquivo do
		 * documento sumiu), não pelo mecanismo de armazenamento.
		 */
		if (resultado.data === null) {
			const erro = resultado.error
			if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO') {
				throw new BaseError<ApplicationErrors>('ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO', {
					id: documento.id.value,
				})
			}
			throw erro
		}

		const { bytes, contentType } = resultado.data

		// 4. registra numa transação curta, e guarda o id que o carimbo vai usar
		const evento = await this.withTransaction(ctx, async transaction => {
			const registrado = await this.eventos.registrar(
				{
					documentoId: documento.id.value,
					usuarioId: usuario.id,
					acao: AcaoDocumento.DOWNLOAD,
					finalidade: input.finalidade,
					descricao: input.descricao ?? null,
				},
				transaction,
			)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: {
					tipo: documento.tipo,
					finalidade: input.finalidade,
					descricao: input.descricao ?? null,
				},
			})
			return registrado
		})

		// 5. carimba em memória — o nome vem de `usuario`, que o token não carrega
		const quemBaixou = await this.usuarios.findById(usuario.id, ctx.tx)
		const marca: Marca = {
			acao: 'DOWNLOAD',
			nome: quemBaixou?.nome ?? usuario.email,
			papel: usuario.papel,
			em: evento.em,
			registroId: evento.id,
		}
		const carimbado = await this.carimbador.carimbar(bytes, contentType, marca)

		// 6. devolve
		// `this['output']` não fecha sozinho com um literal que tem `Uint8Array`: o genérico
		// do `Handler` não tem como saber que este `bytes` é o mesmo do schema.
		return {
			bytes: carimbado,
			nomeArquivo: trocarExtensaoParaPdf(documento.nomeArquivo),
			contentType: 'application/pdf',
		} as this['output']
	}
}
