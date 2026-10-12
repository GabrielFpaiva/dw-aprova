// biome-ignore lint/style/useImportType: token de DI em runtime
import { ClienteRepository } from '@cliente/repositories'
import { exigencias, oQueFalta } from '@documento/objects'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { Banco, EtapaProcesso } from '../enums'
import type { ApplicationErrors } from '../errors'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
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
 * Duas travas da task 03, nesta ordem: a segunda leva de documentos completa para
 * a renda do cliente (`exigencias('SEGUNDA', renda)`, a função que a task 02 deixou pronta), e o
 * formulário assinado recebido (`ProcessoCaixa.registrarEnvio`). Para a renda formal a segunda leva
 * é vazia e passa sem documento nenhum.
 */
@injectable()
export class RegistrarEnvioACaixa extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_envio_a_caixa'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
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
			if (p.etapa === EtapaProcesso.AGUARDANDO_ASSINATURA) {
				const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo ?? null
				const faltam = oQueFalta(
					exigencias('SEGUNDA', renda),
					await this.documentos.findDoCliente(clienteId, tx),
					p.negociacaoId.value,
				)
				if (faltam.length > 0) throw new BaseError<ApplicationErrors>('SEGUNDA_LEVA_INCOMPLETA', { faltam })
			}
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
