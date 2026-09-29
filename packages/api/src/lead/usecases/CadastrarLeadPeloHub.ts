import { Cliente } from '@cliente/entities'
import type { ApplicationErrors as ClienteErrors } from '@cliente/errors'
import { erroDoCpfRepetido } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorretor } from '@equipe/usecases'
import { Lead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { CPFSchema, EmailSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CadastrarLeadPeloHubInputSchema = z.object({
	/** Os mesmos limites do `CadastrarCliente`: a pessoa é a mesma linha de `cliente`. */
	nome: z.string().trim().min(2).max(120),
	/** O lead aponta para um cliente, e o cliente nasce no CPF (spec cliente-e-lead, "uma pessoa só"). */
	cpf: CPFSchema,
	/** O canal do primeiro contato: é por ele que o corretor chama (WhatsApp). */
	telefone: TelefoneSchema,
	email: EmailSchema.optional(),
})

export const CadastrarLeadPeloHubOutputSchema = z.object({
	clienteId: z.string(),
	leadId: z.string(),
})

/**
 * O "Novo lead" da B01 (task 18, decisão do Gabriel em 30/09): enquanto o app do cliente não existe,
 * as pessoas entram pelo Hub. O lead é o acompanhamento comercial de um cliente (`lead.cliente_id`),
 * então o cadastro grava os dois numa transação: o cliente do Hub (`origem = HUB`), **sem jornada**,
 * na carteira de quem cadastra, e o lead dele em `NOVO`. Dali segue o fluxo que já existe na B02:
 * registrar contato, liberar a continuação (sem jornada, só o lead muda: `LiberarContinuacao`) ou
 * encerrar.
 *
 * **Não é o `CadastrarCliente` (B14).** Aquele cadastra quem está na frente do corretor e autorizou a
 * consulta de crédito, e o lead só nasce do bloqueio. Aqui a pessoa ainda não autorizou nada: não há
 * consulta, nem jornada, nem consentimento a pedir. O que se guarda é o que ela deu para ser
 * contatada (nome, telefone, e-mail) e o CPF, que é a identidade no sistema.
 *
 * **CPF repetido** responde como a B14 (`erroDoCpfRepetido`): da carteira de quem cadastra, 409 com o
 * id, e a tela abre o cliente; de outra, ou de ninguém, 409 sem dado nenhum. A corrida de dois
 * cadastros do mesmo CPF é arbitrada pelo índice único (`insertOrFind`), não pelo `findByCpf`.
 *
 * **Quem cadastra.** O corretor, na própria carteira. O Dono também (decisão do Gabriel, 30/09), como
 * na B14: o lead vai para o corretor do `EscolherCorretor`, o de menos clientes em atendimento, e sem
 * corretor ativo o cadastro é recusado (`SEM_CORRETOR_ATIVO`). O CPF repetido, para o Dono, leva
 * sempre o id: ele vê todos os clientes.
 */
@injectable()
export class CadastrarLeadPeloHub extends Handler<
	typeof CadastrarLeadPeloHubInputSchema,
	typeof CadastrarLeadPeloHubOutputSchema
> {
	readonly name = 'cadastrar_lead_pelo_hub'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.DONO] as const
	readonly inputSchema = CadastrarLeadPeloHubInputSchema
	readonly outputSchema = CadastrarLeadPeloHubOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly leads: LeadRepository,
		private readonly escolherCorretor: EscolherCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const existente = await this.clientes.findByCpf(input.cpf)
		if (existente) throw erroDoCpfRepetido(existente, usuario)

		return this.withTransaction(ctx, async tx => {
			const corretorId = await this.corretorResponsavel(ctx, tx)
			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) throw erroDoCpfRepetido(gravado, usuario)

			// Cliente recém-criado nesta transação: ninguém mais pode ter aberto o lead dele.
			const lead = Lead.create({ clienteId: novo.id.value })
			await this.leads.save(lead, tx)

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`, e o autor no evento.
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: novo.id.value,
				dados: { estado: lead.estado, corretorId },
			})
			return { clienteId: novo.id.value, leadId: lead.id.value }
		})
	}

	/**
	 * O corretor cadastra na própria carteira. O Dono não tem carteira: o lead vai para quem o
	 * `EscolherCorretor` escolher, dentro da transação do cadastro, que trava o escolhido contra uma
	 * saída simultânea (como no `CadastrarCliente`).
	 */
	private async corretorResponsavel(ctx: ExecutionContext, tx: Transaction): Promise<string> {
		if (ctx.usuario?.papel === Papel.CORRETOR) return ctx.usuario.id
		const { corretorId } = await this.escolherCorretor.execute({}, { ...ctx, tx })
		if (!corretorId) throw new BaseError<ClienteErrors>('SEM_CORRETOR_ATIVO')
		return corretorId
	}
}
