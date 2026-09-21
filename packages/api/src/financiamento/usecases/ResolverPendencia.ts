// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { EtapaProcesso, TipoRetorno } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, RetornoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput.extend({ retornoId: z.uuid() })
const Output = EtapaOutput
@injectable()
export class ResolverPendencia extends Handler<typeof Input, typeof Output> {
	readonly name = 'resolver_pendencia'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE] as const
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
			const retornos = await this.retornos.listarDoProcesso(p.id.value, tx)
			const r = retornos.find(r => r.id.value === input.retornoId)
			if (!r) throw new BaseError('RETORNO_NAO_ENCONTRADO')
			r.resolver(ctx.usuario!.id)
			await this.retornos.marcarResolvido(r, tx)
			const outras = retornos.some(
				outro =>
					outro.id.value !== r.id.value &&
					outro.toProps().tipo === TipoRetorno.EXIGENCIA &&
					!outro.resolvidoEm,
			)
			if (!outras && p.etapa === EtapaProcesso.PENDENCIA) p.avancar(EtapaProcesso.EM_ANALISE)
			else p.atualizar()
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: { retornoId: input.retornoId, etapa: p.etapa },
			})
			return { etapa: p.etapa }
		})
	}
}
