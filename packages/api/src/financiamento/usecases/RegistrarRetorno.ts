import { Financeiro } from '@financeiro/entities'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { FinanceiroRepository } from '@financeiro/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { RetornoCaixa } from '../entities'
import { EtapaProcesso, TipoRetorno } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, RetornoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { IdInput, IdOutput } from './schemas'

const Input = IdInput.extend({
	tipo: z.enum(TipoRetorno),
	/**
	 * Só para inconformidade: o correspondente passa a correção ao corretor, e ela vira a pendência
	 * dele. Falso é inconformidade que o correspondente mesmo resolve e reenvia.
	 */
	abrePendencia: z.boolean().default(false),
	descricao: z.string().trim().min(1).max(10000),
	recebidoEm: z.coerce.date(),
})
const Output = IdOutput
/**
 * Em conformidade, abre também o financeiro da negociação (task 68, decisão 10 da supertask de 29/09),
 * na mesma transação: o processo encerra e o pós-conformidade começa aguardando a prefeitura. Um por
 * negociação: se ela já tem (a 0053 abriu para as conformidades de antes), fica o que existe.
 */
@injectable()
export class RegistrarRetorno extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_retorno'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly retornos: RetornoCaixaRepository,
		private readonly financeiros: FinanceiroRepository,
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
			const r = RetornoCaixa.criar({ ...input, processoId: p.id.value, registradoPor: ctx.usuario!.id })
			const abertas = (await this.retornos.listarDoProcesso(p.id.value, tx))
				.filter(r => r.abrePendencia && !r.resolvidoEm)
				.map(r => r.id.value)
			p.registrarRetorno(input.tipo, abertas)
			await this.retornos.anexar(r, tx)
			await this.processos.salvar(p, tx)
			const financeiro = await this.abrirFinanceiro(p.etapa, p.negociacaoId.value, p.id.value, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: {
					tipoRetorno: input.tipo,
					abrePendencia: input.abrePendencia,
					etapa: p.etapa,
					...(financeiro ? { financeiroId: financeiro.id.value } : {}),
				},
			})
			return { id: r.id.value }
		})
	}

	/** O financeiro aberto agora; `null` quando o processo não está em conformidade ou a negociação já tem um. */
	private async abrirFinanceiro(
		etapa: EtapaProcesso,
		negociacaoId: string,
		processoId: string,
		tx: Transaction,
	): Promise<Financeiro | null> {
		if (etapa !== EtapaProcesso.CONFORME) return null
		if (await this.financeiros.daNegociacao(negociacaoId, tx)) return null
		const financeiro = Financeiro.abrir({ negociacaoId, processoId })
		await this.financeiros.salvar(financeiro, tx)
		return financeiro
	}
}
