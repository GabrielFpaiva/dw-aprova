import { TipoRenda } from '@cliente/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput
const Output = EtapaOutput

/** As rendas que pedem a entrevista: quem tem alguma parte informal. */
const RENDAS_COM_ENTREVISTA: ReadonlySet<string> = new Set([TipoRenda.INFORMAL, TipoRenda.FORMAL_E_INFORMAL])

/**
 * Marco 3 da task 03: o corretor avisa que a entrevista da renda informal foi feita. Uma marca, e
 * não um agendamento: o Hub não agenda, não convida e não lembra (Gabriel, 23/09). Recusada para o
 * cliente de renda formal, e para o que ainda não declarou renda.
 */
@injectable()
export class RegistrarEntrevistaDaRendaInformal extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_entrevista_da_renda_informal'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo ?? null
			p.registrarEntrevista(ctx.usuario!.id, renda !== null && RENDAS_COM_ENTREVISTA.has(renda))
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: { etapa: p.etapa },
			})
			return { etapa: p.etapa }
		})
	}
}
