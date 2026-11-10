import { Cliente } from '@cliente/entities'
import { erroDoCpfRepetido } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { OrigemDoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { CPFSchema, EmailSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CadastrarLeadPeloHubInputSchema = z
	.object({
		/** Os mesmos limites do `CadastrarCliente`: a pessoa é a mesma linha de `cliente`. */
		nome: z.string().trim().min(2).max(120),
		/**
		 * Opcional desde 04/11 (pedido da corretora: no primeiro contato a pessoa só deixa nome e WhatsApp). Com
		 * CPF, o cliente nasce junto (spec cliente-e-lead, "uma pessoa só"); sem, o lead nasce como o da captura,
		 * sem cliente, e o CPF entra depois pelo vínculo (`VincularLeadAoCliente`).
		 */
		cpf: CPFSchema.optional(),
		/** O canal do primeiro contato: é por ele que o corretor chama (WhatsApp). */
		telefone: TelefoneSchema,
		email: EmailSchema.optional(),
		/**
		 * A autorização da consulta de crédito, que o diálogo pedia até a task 58. O Serasa saiu do fluxo e
		 * o cadastro não consulta: o campo é aceito (o site de antes o manda) e ignorado.
		 */
		consentimento: z.literal(true).optional(),
		/** De onde veio e o que o corretor anotou (decisão do Gabriel, 30/09). Os dois são opcionais. */
		origem: z.enum(OrigemDoLead).optional(),
		observacao: z.string().trim().max(500).optional(),
		/**
		 * "É o seu primeiro imóvel?" (task 84, reunião de 08/10): com CPF o "Novo lead" também cadastra o cliente,
		 * então a pergunta é obrigatória como na A14. Sem CPF não há cliente onde gravá-la, nem o e-mail: os dois
		 * são ignorados. Só registra; não vai para a auditoria.
		 */
		primeiroImovel: z.boolean().optional(),
	})
	.refine(v => v.cpf === undefined || v.primeiroImovel !== undefined, {
		message: 'Informe se é o primeiro imóvel.',
		path: ['primeiroImovel'],
	})

export const CadastrarLeadPeloHubOutputSchema = z.object({
	/** Nulo no lead sem CPF, que nasce sem cliente. */
	clienteId: z.string().nullable(),
	leadId: z.string(),
	/**
	 * Sempre `null` desde a task 58: não há análise de crédito no cadastro. Fica no contrato porque o
	 * site de antes lê o campo, e `null` era o "sem consulta" dele.
	 */
	credito: z.null(),
})

/**
 * O "Novo lead" da B01 (task 18, decisão do Gabriel em 30/09): enquanto o app do cliente não existe,
 * as pessoas entram pelo Hub. O lead é o acompanhamento comercial de um cliente (`lead.cliente_id`),
 * então o cadastro grava os dois numa transação: o cliente do Hub (`origem = HUB`), na carteira de
 * quem cadastra, e o lead dele em `NOVO`. Dali o lead segue na B02 (registrar o contato), e
 * o cliente na fila do dia como "Cliente novo", que leva a ele.
 *
 * **Sem análise de crédito** (task 58, decisão 2 da supertask de 29/09: o Serasa sai do fluxo). O
 * cadastro não consulta o bureau, não inicia jornada e não pede autorização de consulta: é o de
 * antes da #158. Sem jornada não há o que liberar (`LiberarContinuacao` responde `NADA_A_LIBERAR`, e a
 * B02 não mostra o botão), e o lead vivo não segura a negociação (task 60): o corretor a abre direto,
 * pelo cliente.
 *
 * **CPF repetido** responde como a B14 (`erroDoCpfRepetido`): da carteira de quem cadastra, 409 com o
 * id, e a tela abre o cliente; de outra, ou de ninguém, 409 sem dado nenhum. A corrida de dois
 * cadastros do mesmo CPF é arbitrada pelo índice único (`insertOrFind`), não pelo `findByCpf`.
 *
 * **Quem cadastra.** O corretor, na própria carteira, e ele é o corretor de origem do lead (task 60). O
 * Gerente também (decisão do Gabriel, 30/09), como na B14: desde a task 60 o cliente dele fica sem
 * corretor e o lead espera na fila do Gerente a atribuição (task 63). Até ali ia ao de menos clientes
 * em atendimento (`EscolherCorretor`), e sem corretor ativo era recusado. O CPF repetido, para o
 * Gerente, leva sempre o id: ele vê todos os clientes.
 */
@injectable()
export class CadastrarLeadPeloHub extends Handler<
	typeof CadastrarLeadPeloHubInputSchema,
	typeof CadastrarLeadPeloHubOutputSchema
> {
	readonly name = 'cadastrar_lead_pelo_hub'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = CadastrarLeadPeloHubInputSchema
	readonly outputSchema = CadastrarLeadPeloHubOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly leads: LeadRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const corretorId = usuario.papel === Papel.CORRETOR ? usuario.id : null
		const { cpf } = input
		if (!cpf) return this.semCpf(input, corretorId, ctx)

		const existente = await this.clientes.findByCpf(cpf)
		if (existente) throw erroDoCpfRepetido(existente, usuario)

		return this.withTransaction(ctx, async tx => {
			const novo = Cliente.create({ cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })
			novo.declararPrimeiroImovel(input.primeiroImovel as boolean)

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) throw erroDoCpfRepetido(gravado, usuario)

			// Cliente recém-criado nesta transação: ninguém mais pode ter aberto o lead dele.
			const lead = Lead.create({
				clienteId: novo.id.value,
				origem: input.origem,
				observacao: input.observacao,
				corretorOrigemId: corretorId,
			})
			await this.leads.save(lead, tx)

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`, e o autor no evento.
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: novo.id.value,
				dados: { estado: lead.estado, corretorId },
			})
			return { clienteId: novo.id.value, leadId: lead.id.value, credito: null }
		})
	}

	/**
	 * O lead sem CPF: o da captura (`Lead.capturar`), com o contato e sem cliente. Do corretor, nasce com ele de
	 * responsável, na B02 dele; do Gerente, sem responsável, na fila dele, para enviar a um corretor. O mesmo
	 * WhatsApp já na fila sem cliente é `TELEFONE_DE_OUTRO_LEAD` (o índice `lead_captura_telefone_unq`): é a
	 * mesma pessoa, e o Hub diz em vez de devolver o lead de outro como se fosse novo.
	 */
	private semCpf(input: this['input'], corretorId: string | null, ctx: ExecutionContext) {
		return this.withTransaction(ctx, async tx => {
			const recebido = Lead.capturar({
				nome: input.nome,
				telefone: input.telefone,
				origem: input.origem,
				observacao: input.observacao,
				corretorOrigemId: corretorId,
			})
			if (corretorId) recebido.receberResponsavel(corretorId)
			const gravado = await this.leads.capturar(recebido, tx)
			if (gravado.id.value !== recebido.id.value) {
				throw new BaseError<ApplicationErrors>('TELEFONE_DE_OUTRO_LEAD')
			}

			// Sem nome nem telefone: o contato é dado pessoal.
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: recebido.id.value,
				clienteId: null,
				dados: { estado: recebido.estado, corretorId },
			})
			return { clienteId: null, leadId: recebido.id.value, credito: null }
		})
	}
}
