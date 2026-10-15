// packages/api/src/identificacao/usecases/VerificarCodigo.ts
import { Cliente } from '@cliente/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LimiteDeIdentificacao } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CorretorDoLink } from '@equipe/usecases'
import { SessaoDoApp } from '@identificacao/entities'
import type { ApplicationErrors } from '@identificacao/errors'
import { CodigoSchema, hashDe } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository, SessaoRepository } from '@identificacao/repositories'
import { Lead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { emitirTokenDeCliente } from '@shared/auth'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatch } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VerificarCodigoInputSchema = z.object({
	desafioId: z.uuid(),
	codigo: CodigoSchema,
	/** De novo, porque o desafio guarda só o hash: é com ele que o desconhecido nasce. Tem que bater com o hash. */
	cpf: CPFSchema,
	/** O código permanente do corretor do link, como antes chegava na identificação. */
	codigoCorretor: z.string().min(1).max(16).optional(),
})

export const VerificarCodigoOutputSchema = z.object({
	clienteId: z.string(),
	token: z.string(),
	expiraEm: z.date(),
	refreshToken: z.string(),
	refreshExpiraEm: z.date(),
})

/**
 * O código certo é a única porta do token do app (task 29, frente 1).
 *
 * **O cliente desconhecido só nasce aqui** (decisão de 15/10: sem corretor até verificar), com o e-mail do desafio,
 * o lead (task 60) e o corretor do link, se houver. Sem link, fica sem corretor até o Gerente atribuir (task 63).
 * O conhecido ganha o corretor do link só se não tiver um (`atribuirCorretorSeVazio`), como antes.
 *
 * **Uma transação só.** Código certo e cliente nascem juntos: se algo falhar depois (o teto de clientes novos, por
 * exemplo), o rollback desfaz também a verificação, e o mesmo código ainda vale na nova tentativa.
 *
 * **O código errado conta a tentativa antes de o erro subir.** A transação devolve o erro (não lança) para
 * gravar o desafio, e o erro é lançado depois. Sem isso, o rollback desfaria a tentativa.
 *
 * `insertOrFind` porque dois desafios do mesmo CPF desconhecido podem ser verificados em seguida (o app chamou a
 * identificação duas vezes): o segundo acha o cliente que o primeiro criou, e o lead só nasce com o cliente novo.
 */
@injectable()
export class VerificarCodigo extends Handler<
	typeof VerificarCodigoInputSchema,
	typeof VerificarCodigoOutputSchema
> {
	readonly name = 'verificar_codigo'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = VerificarCodigoInputSchema
	readonly outputSchema = VerificarCodigoOutputSchema

	constructor(
		private readonly desafios: DesafioRepository,
		private readonly sessoes: SessaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly leads: LeadRepository,
		private readonly corretorDoLink: CorretorDoLink,
		private readonly limite: LimiteDeIdentificacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const resultado = await this.withTransaction(ctx, async tx => {
			const desafio = await this.desafios.findByIdForUpdate(input.desafioId, tx)
			if (!desafio || desafio.cpfHash !== hashDe(input.cpf))
				throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			const { error: erro } = tryCatch(() => desafio.verificar(input.codigo, agora))
			if (erro) {
				if ((erro as BaseError).code !== 'CODIGO_INVALIDO') throw erro
				// Devolvido, e não lançado: a transação termina e grava a tentativa; o erro sobe depois.
				await this.desafios.save(desafio, tx)
				return { errado: erro }
			}
			await this.desafios.save(desafio, tx)

			const { corretorId: doLink } = await this.corretorDoLink.execute(
				{ codigoCorretor: input.codigoCorretor },
				{ ...ctx, tx },
			)

			let alvo: { clienteId: string; novo: boolean }
			if (desafio.clienteId) alvo = await this.doConhecido(desafio.clienteId, doLink, tx)
			else {
				if (!desafio.destino) throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
				alvo = await this.doDesconhecido(input.cpf, desafio.destino, doLink, tx)
			}
			const { clienteId, novo } = alvo

			const { sessao, refreshToken } = SessaoDoApp.abrir(clienteId, agora)
			await this.sessoes.save(sessao, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: clienteId,
				clienteId,
				dados: { desafioId: desafio.id.value, novo, ...(novo && doLink ? { corretorId: doLink } : {}) },
			})
			return { clienteId, refreshToken, refreshExpiraEm: sessao.expiraEm }
		})
		if ('errado' in resultado) throw resultado.errado

		const { token, expiraEm } = await emitirTokenDeCliente(resultado.clienteId)
		return { ...resultado, token, expiraEm }
	}

	private async doConhecido(clienteId: string, doLink: string | null, tx: Transaction) {
		if (doLink) await this.clientes.atribuirCorretorSeVazio(clienteId, doLink, tx)
		return { clienteId, novo: false }
	}

	private async doDesconhecido(cpf: string, email: string, doLink: string | null, tx: Transaction) {
		if (this.limite.clienteNovo() === 'excesso')
			throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
		const candidato = Cliente.create({ cpf, corretorId: doLink })
		candidato.informarDados({ email })
		const persistido = await this.clientes.insertOrFind(candidato, tx)
		const novo = persistido.id.value === candidato.id.value
		if (novo)
			await this.leads.insertOrFind(
				Lead.create({ clienteId: persistido.id.value, corretorOrigemId: doLink }),
				tx,
			)
		return { clienteId: persistido.id.value, novo }
	}
}
