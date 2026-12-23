// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { Simulacao } from '../entities'
import { conferirPdfDaSimulacao } from '../objects/conferirPdfDaSimulacao'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, SimulacaoRepository } from '../repositories'
import { carregarProcesso, carregarProcessoDoCliente } from './carregarProcesso'
import { IdInput, IdOutput, ValoresInput } from './schemas'

/** `pdf` é a chave que `IniciarPdfDaSimulacao` deu, com o arquivo já no storage. */
const Input = IdInput.extend(ValoresInput.shape).extend({ pdf: z.string() })
const Output = IdOutput

/**
 * Passo 5 da C04 (spec da simulação por PDF, §3): a simulação nasce aqui, numa linha só, já com as
 * colunas do arquivo.
 *
 * - **Grava o que quem simulou conferiu, não o que o leitor achou**: ele pode ter corrigido.
 * - **O cliente vem do processo, nunca do PDF.** O PDF não tem nome nem CPF, e o nome do arquivo —
 *   o único lugar onde o nome do cliente aparece — não é lido nem guardado. A chave tem de ser
 *   deste processo (`conferirPdfDaSimulacao`), e o banco confere de novo.
 */
@injectable()
export class RegistrarSimulacao extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_simulacao'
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
		private readonly simulacoes: SimulacaoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// O alcance antes do storage: fora dele, o erro é o mesmo de processo inexistente.
		const alcancado = await carregarProcesso(this.processos, this.negociacoes, input.id, ctx, true)
		// Chamada de rede, fora da transação — ver a mesma nota em `ConfirmarAnexo`.
		const { pdf } = await conferirPdfDaSimulacao(this.storage, alcancado.id.value, input.pdf)
		return this.withTransaction(ctx, async tx => {
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			p.registrarSimulacao()
			const { id: _processo, pdf: _chave, ...valores } = input
			const s = Simulacao.criar({ ...valores, processoId: p.id.value, registradaPor: ctx.usuario!.id, pdf })
			await this.simulacoes.anexar(s, tx)
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				// Nenhum valor da simulação nem dado do proponente: só a etapa e se veio com o PDF.
				dados: { etapa: p.etapa, comPdf: true },
			})
			return { id: s.id.value }
		})
	}
}
