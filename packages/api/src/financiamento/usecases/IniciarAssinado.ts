// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import { Papel } from '@shared/auth'
import { Id } from '@shared/objects'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import { BYTES_POR_MB, TETO_DE_ARQUIVO_BYTES } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { chaveDoFormulario } from '../entities'
import { EtapaProcesso } from '../enums'
import type { ApplicationErrors } from '../errors'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { IdInput } from './schemas'

const Input = IdInput.extend({
	contentType: z.literal('application/pdf'),
	tamanhoBytes: z.number().int().positive().max(TETO_DE_ARQUIVO_BYTES),
})
const Output = z.object({ chave: z.string(), url: z.string(), expiraEm: z.date() })

/**
 * Passo 1 do assinado pelo corretor (task 88, reunião de 08/10): a URL assinada para ele subir o PDF do
 * formulário assinado, sob o mesmo `formulario/<processo>/` do formulário em branco. O passo 2 é o
 * `RegistrarAssinadoRecebido` com a chave.
 *
 * As travas são as do marco 4, antes de o arquivo subir: na etapa de assinatura, com o formulário
 * liberado e o assinado ainda não registrado (por ninguém: quem registra primeiro fecha o marco). Como o
 * `IniciarFormulario`, **não grava nada no processo**: o arquivo só vale quando o marco é registrado.
 */
@injectable()
export class IniciarAssinado extends Handler<typeof Input, typeof Output> {
	readonly name = 'iniciar_assinado'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const chave = await this.withTransaction(ctx, async tx => {
			const limiteMb = await limiteDeArquivoVigenteMb(tx)
			if (input.tamanhoBytes > limiteMb * BYTES_POR_MB)
				throw new BaseError<ApplicationErrors>(
					'ARQUIVO_ACIMA_DO_LIMITE',
					{ limiteMb, tamanhoBytes: input.tamanhoBytes },
					{ limiteMb: String(limiteMb) },
				)
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			if (p.etapa !== EtapaProcesso.AGUARDANDO_ASSINATURA)
				throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { etapa: p.etapa })
			if (p.marcos.assinadoRecebido)
				throw new BaseError('MARCO_JA_REGISTRADO', { marco: 'ASSINADO_RECEBIDO' })
			if (!p.marcos.formulario) throw new BaseError('FORMULARIO_NAO_LIBERADO')
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: {},
			})
			return chaveDoFormulario(p.id.value, new Id().value)
		})
		// Assinar fora da transação: é chamada de rede, e um novo pedido gera outra chave.
		const { url, expiresAt } = await this.storage.signedUploadUrl(chave)
		return { chave, url, expiraEm: expiresAt }
	}
}
