import { Cliente } from '@cliente/entities'
import type { ApplicationErrors as ClienteErrors } from '@cliente/errors'
import { erroDoCpfRepetido } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultarCredito } from '@credito/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorretor } from '@equipe/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito, IniciarJornada } from '@jornada/usecases'
import { Lead } from '@lead/entities'
import { OrigemDoLead } from '@lead/enums'
import { analisarCredito } from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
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
	/**
	 * A declaração do corretor (ou do Gerente) de que a pessoa autorizou a consulta de crédito, no
	 * diálogo. Obrigatória: sem ela o lead não é cadastrado (decisão do Gabriel, 30/09). Vai para a
	 * consulta gravada (`consulta_serasa.consentimento`, com o autor) e para a auditoria do cadastro.
	 */
	consentimento: z.literal(true),
	/** De onde veio e o que o corretor anotou (decisão do Gabriel, 30/09). Os dois são opcionais. */
	origem: z.enum(OrigemDoLead).optional(),
	observacao: z.string().trim().max(500).optional(),
})

export const CadastrarLeadPeloHubOutputSchema = z.object({
	clienteId: z.string(),
	leadId: z.string(),
	/**
	 * A análise automática: aprovado (o lead já foi liberado), reprovado (segue na fila, com o motivo)
	 * ou pendente (o bureau não respondeu). `null` é o bureau não configurado: sem consulta, como antes.
	 */
	credito: z.enum(['LIBERADO', 'BLOQUEADO', 'PENDENTE']).nullable(),
})

/**
 * O "Novo lead" da B01 (task 18, decisão do Gabriel em 30/09): enquanto o app do cliente não existe,
 * as pessoas entram pelo Hub. O lead é o acompanhamento comercial de um cliente (`lead.cliente_id`),
 * então o cadastro grava os dois numa transação: o cliente do Hub (`origem = HUB`), na carteira de
 * quem cadastra, e o lead dele em `NOVO`. Dali segue o fluxo que já existe na B02: registrar contato,
 * liberar a continuação ou encerrar.
 *
 * **Análise de crédito automática** (decisão do Gabriel, 30/09). Quem cadastra declara que a pessoa
 * autorizou a consulta (`consentimento`, obrigatório). Com o bureau configurado, o cliente entra na
 * jornada do app (`CPF_INFORMADO`) na mesma transação, e depois do commit o crédito é analisado pelo
 * caminho do app (`analisarCredito`): aprovado libera o lead, reprovado o deixa na fila com o motivo,
 * sem resposta fica pendente (a rotina e o "Tentar de novo" da B02 repetem). Sem bureau, não há
 * jornada nem consulta, e a liberação manual com motivo é o caminho.
 *
 * **CPF repetido** responde como a B14 (`erroDoCpfRepetido`): da carteira de quem cadastra, 409 com o
 * id, e a tela abre o cliente; de outra, ou de ninguém, 409 sem dado nenhum. A corrida de dois
 * cadastros do mesmo CPF é arbitrada pelo índice único (`insertOrFind`), não pelo `findByCpf`.
 *
 * **Quem cadastra.** O corretor, na própria carteira. O Gerente também (decisão do Gabriel, 30/09), como
 * na B14: o lead vai para o corretor do `EscolherCorretor`, o de menos clientes em atendimento, e sem
 * corretor ativo o cadastro é recusado (`SEM_CORRETOR_ATIVO`). O CPF repetido, para o Gerente, leva
 * sempre o id: ele vê todos os clientes.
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
		private readonly escolherCorretor: EscolherCorretor,
		private readonly iniciarJornada: IniciarJornada,
		private readonly consultarCredito: ConsultarCredito,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
		private readonly bureau: ConsultaCreditoProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const existente = await this.clientes.findByCpf(input.cpf)
		if (existente) throw erroDoCpfRepetido(existente, usuario)

		const feito = await this.withTransaction(ctx, async tx => {
			const corretorId = await this.corretorResponsavel(ctx, tx)
			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) throw erroDoCpfRepetido(gravado, usuario)

			// Cliente recém-criado nesta transação: ninguém mais pode ter aberto o lead dele.
			const lead = Lead.create({
				clienteId: novo.id.value,
				origem: input.origem,
				observacao: input.observacao,
			})
			await this.leads.save(lead, tx)

			// Com o bureau, o lead entra na jornada do app, em `CPF_INFORMADO`, esperando a análise.
			if (this.bureau.configurado)
				await this.iniciarJornada.execute({ clienteId: novo.id.value }, { ...ctx, tx })

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`, e o autor no evento.
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: novo.id.value,
				dados: { estado: lead.estado, corretorId, consentimento: input.consentimento },
			})
			return { clienteId: novo.id.value, leadId: lead.id.value }
		})

		/**
		 * A análise de crédito, com o cadastro já confirmado: a chamada ao bureau (até 8 s) não segura a
		 * transação, e o que vier dela não desfaz o lead. É o passo do app depois do `IniciarJornada`.
		 */
		if (!this.bureau.configurado) return { ...feito, credito: null }
		const credito = await analisarCredito(
			this.consultarCredito,
			this.aplicarResultado,
			{ cpf: input.cpf, clienteId: feito.clienteId, consentimento: input.consentimento },
			ctx,
		)
		return { ...feito, credito }
	}

	/**
	 * O corretor cadastra na própria carteira. O Gerente não tem carteira: o lead vai para quem o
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
