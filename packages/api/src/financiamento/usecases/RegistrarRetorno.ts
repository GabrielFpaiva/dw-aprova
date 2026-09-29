// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { RetornoCaixa } from '../entities'
import { TipoRetorno } from '../enums'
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
@injectable()
export class RegistrarRetorno extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_retorno'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly retornos: RetornoCaixaRepository,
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
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: { tipoRetorno: input.tipo, abrePendencia: input.abrePendencia, etapa: p.etapa },
			})
			return { id: r.id.value }
		})
	}
}
