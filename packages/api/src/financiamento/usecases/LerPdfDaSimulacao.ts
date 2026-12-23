// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { conferirPdfDaSimulacao } from '../objects/conferirPdfDaSimulacao'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { LeitorDeSimulacaoCaixa, TOTAL_DE_CAMPOS } from '../objects/leitor'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcesso } from './carregarProcesso'
import { IdInput, ValoresInput } from './schemas'

const Input = IdInput.extend({ chave: z.string() })
const Output = z.object({
	/** O que o leitor achou; o que falta, quem simula (correspondente ou corretor) completa. */
	campos: ValoresInput.extend({ perguntas: ValoresInput.shape.perguntas.partial() }).partial(),
	naoEncontrados: z.array(z.string()),
	/** O "Y" de "Lido: X de Y campos". */
	total: z.number(),
})

/**
 * Passo 3 da C04: lê o PDF que o navegador acabou de subir e devolve os campos para quem simula
 * conferir. Não grava nada — quem grava é o `RegistrarSimulacao`, com o que ele
 * conferiu, que pode não ser o que o leitor achou.
 *
 * **O cliente vem do processo, nunca do PDF.** O arquivo não tem nome nem CPF; o nome do cliente só
 * aparece no nome do arquivo, que nem chega aqui.
 */
@injectable()
export class LerPdfDaSimulacao extends Handler<typeof Input, typeof Output> {
	readonly name = 'ler_pdf_da_simulacao'
	readonly auditoria = 'somente-leitura'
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
		private readonly leitor: LeitorDeSimulacaoCaixa,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const p = await carregarProcesso(this.processos, this.negociacoes, input.id, ctx, true)
		const { bytes } = await conferirPdfDaSimulacao(this.storage, p.id.value, input.chave)
		const leitura = await this.leitor.ler(bytes)
		return { ...leitura, total: TOTAL_DE_CAMPOS }
	}
}
