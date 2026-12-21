// biome-ignore lint/style/useImportType: token de DI em runtime
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { Banco, EtapaProcesso } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { conferirLevas } from './conferirLevas'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput.extend({
	protocolo: z.string().trim().min(1).max(200),
	enviadoEm: z.coerce.date(),
	/** Task 33: o banco para onde a documentação foi, obrigatório. Fora da lista é 400 do zod. */
	banco: z.enum(Banco),
})
const Output = EtapaOutput

/**
 * O envio ao banco (o nome ficou da Caixa; o banco é escolhido desde a task 33 e fica gravado no processo).
 * Duas travas da task 03, nesta ordem: as levas (`conferirLevas` até a segunda: o estado civil declarado,
 * a segunda leva e a primeira anexadas, e as duas aprovadas pelo correspondente, task 105) e o formulário
 * assinado recebido (`ProcessoCaixa.registrarEnvio`).
 */
@injectable()
export class RegistrarEnvioACaixa extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_envio_a_caixa'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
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
			// Fora da etapa de assinatura quem responde é a entidade, com a transição inválida.
			if (p.etapa === EtapaProcesso.AGUARDANDO_ASSINATURA)
				await conferirLevas(
					this.clientes,
					this.documentos,
					{ clienteId, negociacaoId: p.negociacaoId.value, ate: 'SEGUNDA' },
					tx,
				)
			p.registrarEnvio(input.protocolo, input.enviadoEm, input.banco)
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: { etapa: p.etapa, protocolo: input.protocolo, banco: input.banco },
			})
			return { etapa: p.etapa }
		})
	}
}
