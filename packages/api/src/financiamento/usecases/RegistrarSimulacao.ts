// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { Simulacao } from '../entities'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, SimulacaoRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { IdInput, IdOutput, ValoresInput } from './schemas'

const Input = IdInput.extend(ValoresInput.shape)
const Output = IdOutput
@injectable()
export class RegistrarSimulacao extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_simulacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly simulacoes: SimulacaoRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				contexto,
				true,
			)
			p.registrarSimulacao()
			const s = Simulacao.criar({ ...input, processoId: p.id.value, registradaPor: ctx.usuario!.id })
			await this.simulacoes.anexar(s, tx)
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: { etapa: p.etapa },
			})
			return { id: s.id.value }
		})
	}
}
