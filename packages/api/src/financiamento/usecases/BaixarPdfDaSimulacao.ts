// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { StorageErrors } from '@shared/storage'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { ApplicationErrors } from '../errors'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, SimulacaoRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { IdInput } from './schemas'

const Input = IdInput
const Output = z.object({
	bytes: z.instanceof(Uint8Array),
	nomeArquivo: z.string(),
	contentType: z.string(),
})

/**
 * O PDF da simulação, para abrir ou baixar: o corretor mostra ao cliente, o correspondente e o
 * administrador conferem.
 *
 * 🔴 **Este download NÃO segue o ritual do C07, de propósito.** Decisão de 23/09 (spec da simulação
 * por PDF, decisão 9; fluxo do correspondente, F:69-76), entre três opções: "aberto para quem
 * alcança o processo". Sem finalidade declarada e sem carimbo — o corretor mostra a simulação ao
 * cliente o tempo todo, e o ritual atrapalharia mais do que protegeria. **Não** reuse nem
 * "uniformize" com o `BaixarDocumento`, que exige finalidade e carimba o documento do cliente: são
 * dois caminhos diferentes, e o teste `DownloadsLadoALado.test.ts` mostra os dois juntos.
 *
 * O que continua igual: o download fica na auditoria. O evento é da `simulacao`, e não do
 * `processo_caixa` — evento de processo zera o relógio do "processo parado"
 * (`rotina/repositories/Candidatos.ts`) e entra na trilha de etapas das telas.
 *
 * Alcance: o de `carregarProcessoDoCliente` em modo leitura, sem prazo — quem alcança o processo
 * alcança o PDF. Fora dele, e para id que não existe, o mesmo `PROCESSO_NAO_ENCONTRADO`: um 403
 * confirmaria que a simulação existe.
 */
@injectable()
export class BaixarPdfDaSimulacao extends Handler<typeof Input, typeof Output> {
	readonly name = 'baixar_pdf_da_simulacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly simulacoes: SimulacaoRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const s = await this.simulacoes.findById(input.id, ctx.tx)
		if (!s) throw new BaseError<ApplicationErrors>('PROCESSO_NAO_ENCONTRADO')
		const { clienteId } = await carregarProcessoDoCliente(this.processos, this.negociacoes, s.processoId, ctx)
		const pdf = s.pdf
		if (!pdf) throw new BaseError<ApplicationErrors>('PDF_DA_SIMULACAO_INEXISTENTE', { id: input.id })

		// Os bytes antes da auditoria, fora de transação: download que falhou não vira evento.
		let bytes: Uint8Array
		try {
			bytes = (await this.storage.baixar(pdf.chave)).bytes
		} catch (erro) {
			if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO')
				throw new BaseError<ApplicationErrors>('ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO', { id: input.id })
			throw erro
		}
		await this.withTransaction(ctx, tx =>
			this.auditar(tx, ctx, { entidade: 'simulacao', entidadeId: s.id.value, clienteId, dados: {} }),
		)
		// Sem o nome original do arquivo: ele é o nome do cliente (spec, "Em aberto" 2).
		const dia = s.dataSimulacao ?? s.toProps().registradaEm.toISOString().slice(0, 10)
		return { bytes, nomeArquivo: `simulacao-${dia}.pdf`, contentType: 'application/pdf' } as this['output']
	}
}
