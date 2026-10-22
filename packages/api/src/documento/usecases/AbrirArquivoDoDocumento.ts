// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { AcaoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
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
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Carimbador, type Marca } from '@shared/pdf'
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

export const AbrirArquivoDoDocumentoInputSchema = z.object({ id: z.uuid() })

export const AbrirArquivoDoDocumentoOutputSchema = z.object({
	bytes: z.instanceof(Uint8Array),
	nomeArquivo: z.string(),
	contentType: z.string(),
})

/**
 * O visualizador da C03 e da B09: o arquivo para ler na tela.
 *
 * Diferente de `BaixarDocumento`, não pede finalidade: é leitura dentro do Hub, não o arquivo saindo para
 * o banco. Por isso registra `ABERTURA`, não `DOWNLOAD`, e é o registro de abertura da tela: a C03 não
 * chama mais `GET /documentos/:id` à parte.
 *
 * Desde a task 34 (decisão 7 da supertask, Gabriel em 12/10) **o PDF sai carimbado** com a marca da
 * abertura ("Aberto por …"), que aponta para o evento `ABERTURA` desta chamada: o leitor do navegador e a
 * aba do celular não mostram mais o original sem marca. A imagem sai como veio, sem carimbo, porque a C03
 * precisa do zoom e do giro. PDF que não carimba (protegido por senha, corrompido) é recusado com
 * `DOCUMENTO_NAO_CARIMBAVEL`: nada sai sem marca.
 *
 * A ordem é a do download, pelos mesmos motivos: autoriza, busca os bytes fora de transação (é rede),
 * registra numa transação curta guardando o evento (a marca precisa do id dele), e só então carimba. Uma
 * falha do storage não deixa na auditoria uma abertura que não aconteceu; uma falha ao carimbar deixa a
 * `ABERTURA` registrada sem arquivo entregue, a mesma janela que o `BaixarDocumento` aceita.
 */
@injectable()
export class AbrirArquivoDoDocumento extends Handler<
	typeof AbrirArquivoDoDocumentoInputSchema,
	typeof AbrirArquivoDoDocumentoOutputSchema
> {
	readonly name = 'abrir_arquivo_do_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = AbrirArquivoDoDocumentoInputSchema
	readonly outputSchema = AbrirArquivoDoDocumentoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly eventos: EventoDocumentoRepository,
		private readonly storage: DocumentoStorage,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly carimbador: Carimbador,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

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

		const resultado = await tryCatchAsync(() => this.storage.baixar(documento.chave))
		if (resultado.data === null) {
			const erro = resultado.error
			if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO') {
				throw new BaseError<ApplicationErrors>('ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO', {
					id: documento.id.value,
				})
			}
			throw erro
		}

		const evento = await this.withTransaction(ctx, async transaction => {
			const registrado = await this.eventos.registrar(
				{
					documentoId: documento.id.value,
					usuarioId: usuario.id,
					acao: AcaoDocumento.ABERTURA,
					finalidade: null,
					descricao: null,
				},
				transaction,
			)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: { tipo: documento.tipo },
			})
			return registrado
		})

		const { bytes } = resultado.data
		/**
		 * O tipo é o que o documento validou na confirmação (`verificarArquivoEnviado`), e não o cabeçalho do
		 * `baixar`: o storage devolve o `content-type` cru (`application/pdf; charset=binary`) ou
		 * `application/octet-stream` sem cabeçalho, e decidir por ele mandava o PDF original, sem marca (review
		 * da #249). Os bytes que não forem PDF de fato não carimbam e caem no `DOCUMENTO_NAO_CARIMBAVEL`.
		 */
		const contentType = documento.contentType === 'image/jpg' ? 'image/jpeg' : documento.contentType
		// Mesmo cast do `BaixarDocumento`: o genérico do `Handler` não fecha sozinho com `Uint8Array`.
		if (contentType !== 'application/pdf')
			return { bytes, nomeArquivo: documento.nomeArquivo, contentType } as this['output']

		// o nome vem de `usuario`, que o token não carrega
		const quemAbriu = await this.usuarios.findById(usuario.id, ctx.tx)
		const marca: Marca = {
			acao: 'ABERTURA',
			nome: quemAbriu?.nome ?? usuario.email,
			papel: usuario.papel,
			em: evento.em,
			registroId: evento.id,
		}
		const carimbado = await tryCatchAsync(() => this.carimbador.carimbar(bytes, contentType, marca))
		if (carimbado.data === null)
			throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_CARIMBAVEL', {
				id: documento.id.value,
				motivo: carimbado.error instanceof Error ? carimbado.error.message : String(carimbado.error),
			})
		return { bytes: carimbado.data, nomeArquivo: documento.nomeArquivo, contentType } as this['output']
	}
}
