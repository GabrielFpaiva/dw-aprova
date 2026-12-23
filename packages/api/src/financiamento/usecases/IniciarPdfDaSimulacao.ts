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
import { chaveDoPdfDaSimulacao } from '../entities'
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
 * Passo 1 da C04 (spec da simulação por PDF, §3): a URL assinada para o navegador enviar o PDF do
 * simulador direto ao bucket de documentos, sob `simulacao/<processo>/`.
 *
 * **Não grava linha.** A simulação só nasce no "Salvar" (`RegistrarSimulacao`), já com as colunas do
 * arquivo — é o append-only da simulação, e evita um estado "enviando" que todo leitor teria de
 * ignorar. Arquivo que sobe e nunca vira simulação fica no bucket sem linha; varrer o prefixo por
 * idade está anotado para depois, com a política de retenção.
 *
 * A chave é um id nosso, sem o nome do arquivo: o nome é o do cliente.
 */
@injectable()
export class IniciarPdfDaSimulacao extends Handler<typeof Input, typeof Output> {
	readonly name = 'iniciar_pdf_da_simulacao'
	readonly auditoria = 'registra'
	/**
	 * O corretor simula na carteira dele, com as mesmas regras (task 66, decisão 8 da reunião de 29/09).
	 * O alcance é o de `carregarProcesso`: fora dele, `PROCESSO_NAO_ENCONTRADO`, nunca 403.
	 */
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE] as const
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
				// O limite vai na resposta: a C04 escreve "passa do limite de N MB".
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
			// A mesma trava do `RegistrarSimulacao`, antes de o arquivo subir: depois do aceite não há simulação nova.
			if (!p.aceitaSimulacao) throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { etapa: p.etapa })
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: {},
			})
			return chaveDoPdfDaSimulacao(p.id.value, new Id().value)
		})
		// Assinar fora da transação: é chamada de rede, e um novo pedido gera outra chave.
		const { url, expiresAt } = await this.storage.signedUploadUrl(chave)
		return { chave, url, expiraEm: expiresAt }
	}
}
