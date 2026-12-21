// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { EtapaProcesso } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, RetornoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput
const Output = EtapaOutput
@injectable()
export class AvancarEtapaBancaria extends Handler<typeof Input, typeof Output> {
	readonly name = 'avancar_etapa_bancaria'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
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
			// Enviado entra em análise; não conforme, corrigido e reenviado, volta a ela.
			if (p.etapa === EtapaProcesso.DOCUMENTACAO_ENVIADA) p.avancar(EtapaProcesso.EM_ANALISE)
			else if (p.etapa === EtapaProcesso.INCONFORME) {
				// Reenviar com correção do corretor aberta a tiraria da fila dele (que só olha INCONFORME).
				const abertas = (await this.retornos.listarDoProcesso(p.id.value, tx)).filter(
					r => r.abrePendencia && !r.resolvidoEm,
				)
				if (abertas.length > 0)
					throw new BaseError('CORRECAO_EM_ABERTO', { retornos: abertas.map(r => r.id.value) })
				p.reenviar()
			} else throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: p.etapa })
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: { etapa: p.etapa },
			})
			return { etapa: p.etapa }
		})
	}
}
