// packages/api/src/identificacao/usecases/VerificarCodigo.ts
import { Cliente } from '@cliente/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LimiteDeIdentificacao } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CorretorDoLink } from '@equipe/usecases'
import { SessaoDoApp } from '@identificacao/entities'
import type { ApplicationErrors, DomainErrors } from '@identificacao/errors'
import { CodigoSchema, hashDe, versaoAceitaNaEntrada } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository, SessaoRepository } from '@identificacao/repositories'
import { Jornada } from '@jornada/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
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
 * **A jornada nasce aqui** (frente 3): para o cliente novo e para o que já existe sem jornada (o cadastrado no Hub
 * começa na primeira entrada no app); a que já existe não volta ao começo. O aceite dos termos que abriu o desafio
 * vai para o cliente na mesma transação, e o mais recente vale.
 *
 * **Uma transação só.** Código certo e cliente nascem juntos: se algo falhar depois (o teto de clientes novos, por
 * exemplo), o rollback desfaz também a verificação, e o mesmo código ainda vale na nova tentativa.
 *
 * **O código errado conta a tentativa antes de o erro subir.** A transação devolve o erro (não lança) para
 * gravar o desafio, e o erro é lançado depois. Sem isso, o rollback desfaria a tentativa.
 *
 * `insertOrFind` porque dois desafios do mesmo CPF desconhecido podem ser verificados em seguida (o app chamou a
 * identificação duas vezes): o segundo acha o cliente que o primeiro criou, e o lead só nasce com o cliente novo.
 *
 * **O token só sai para o cliente cujo e-mail de cadastro é, agora, o destino do desafio.** O segundo desafio, se o
 * e-mail for outro, e o desafio aberto antes de o corretor cadastrar o cliente (ou de o e-mail mudar) acabam em
 * `DESAFIO_EXPIRADO`; senão o código de um e-mail abriria a conta de quem tem outro.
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
		private readonly jornadas: JornadaRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		// a vaga do teto de clientes novos é reservada antes do insert e devolvida se não virou cliente novo
		const vaga = { reservada: false, usada: false }
		try {
			return await this.verificar(input, ctx, agora, vaga)
		} finally {
			if (vaga.reservada && !vaga.usada) this.limite.devolverClienteNovo()
		}
	}

	private async verificar(
		input: this['input'],
		ctx: ExecutionContext,
		agora: Date,
		vaga: { reservada: boolean; usada: boolean },
	): Promise<this['output']> {
		const resultado = await this.withTransaction(ctx, async tx => {
			const desafio = await this.desafios.findByIdForUpdate(input.desafioId, tx)
			if (!desafio || desafio.cpfHash !== hashDe(input.cpf))
				throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			// Antes do código, e sem contar tentativa: o desafio aberto com outra versão dos termos, ou sem aceite (os de
			// antes da 0074), não emite sessão, jornada nem aceite. O app volta à 03 (review do Codex na #272).
			if (!versaoAceitaNaEntrada(desafio.aceite?.versao))
				throw new BaseError<ApplicationErrors>('TERMOS_DESATUALIZADOS')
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
			if (!desafio.destino) throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			if (desafio.clienteId) alvo = await this.doConhecido(desafio.clienteId, desafio.destino, doLink, tx)
			else alvo = await this.doDesconhecido(input.cpf, desafio.destino, doLink, vaga, tx)
			const { clienteId, novo } = alvo
			const aceite = desafio.aceite
			if (aceite) await this.clientes.registrarAceiteDosTermos(clienteId, aceite, tx)
			// desde a task 58 nada mais inicia a jornada: sem ela, o GET /jornada do app dá 404 (frente 3, decisão 8)
			const jornadaIniciada = await this.jornadas.iniciarSeAusente(Jornada.create({ clienteId }), tx)

			const { sessao, refreshToken } = SessaoDoApp.abrir(clienteId, agora)
			await this.sessoes.save(sessao, tx)
			await this.sessoes.apagarVencidasDoCliente(clienteId, agora, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: clienteId,
				clienteId,
				dados: {
					desafioId: desafio.id.value,
					novo,
					...(novo && doLink ? { corretorId: doLink } : {}),
					jornadaIniciada,
				},
			})
			return { clienteId, novo, sessaoId: sessao.id.value, refreshToken, refreshExpiraEm: sessao.expiraEm }
		})
		if ('errado' in resultado) throw resultado.errado
		const { novo, sessaoId, ...sessao } = resultado
		// commit feito: a vaga só fica gasta se o cliente nasceu agora
		vaga.usada = novo

		const { token, expiraEm } = await emitirTokenDeCliente(sessao.clienteId, sessaoId)
		return { ...sessao, token, expiraEm }
	}

	/** O e-mail do cadastro mudou depois de o código sair: o código foi para um endereço que não é mais o dele. */
	private async doConhecido(clienteId: string, destino: string, doLink: string | null, tx: Transaction) {
		const atual = await this.clientes.findByIdForUpdate(clienteId, tx)
		if (!atual || atual.email !== destino) throw new BaseError<DomainErrors>('DESAFIO_EXPIRADO')
		if (doLink) await this.clientes.atribuirCorretorSeVazio(clienteId, doLink, tx)
		return { clienteId, novo: false }
	}

	private async doDesconhecido(
		cpf: string,
		email: string,
		doLink: string | null,
		vaga: { reservada: boolean },
		tx: Transaction,
	) {
		// o CPF que já virou cliente (outro desafio, ou o corretor) não reserva vaga; a corrida entre dois
		// desconhecidos reserva nos dois, e o que achar o cliente do outro devolve
		if (!(await this.clientes.findByCpf(cpf, tx))) {
			vaga.reservada = true
			if (this.limite.clienteNovo() === 'excesso')
				throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
		}
		const candidato = Cliente.create({ cpf, corretorId: doLink })
		candidato.informarDados({ email })
		const persistido = await this.clientes.insertOrFind(candidato, tx)
		const novo = persistido.id.value === candidato.id.value
		// O cliente já existia (o corretor o cadastrou, ou outro desafio o criou com outro e-mail) depois de o
		// código sair: o código provou o e-mail do desafio, não o do cadastro. O rollback desfaz tudo e o app
		// recomeça no CPF, agora pela rota certa.
		if (!novo && persistido.email !== email) throw new BaseError<DomainErrors>('DESAFIO_EXPIRADO')
		if (novo)
			await this.leads.insertOrFind(
				Lead.create({ clienteId: persistido.id.value, corretorOrigemId: doLink }),
				tx,
			)
		return { clienteId: persistido.id.value, novo }
	}
}
