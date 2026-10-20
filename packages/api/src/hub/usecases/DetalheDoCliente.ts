import { EstadoCivil } from '@cliente/enums'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ETAPAS_COMERCIAIS, LeiturasDoHub, PASSOS_DA_JORNADA } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DetalheDoClienteInputSchema = z.object({ id: z.uuid() })

export const DetalheDoClienteOutputSchema = z.object({
	cliente: z.object({
		id: z.string(),
		nome: z.string(),
		cpf: z.string(),
		telefone: z.string().nullable(),
		/**
		 * O número inteiro, para o WhatsApp da B16 e da A04. O corretor da carteira e o Gerente recebem
		 * (task 92, reunião de 08/10: o contato rápido vale em toda tela).
		 */
		telefoneParaContato: z.string().nullable(),
		/** Há e-mail no cadastro? Só o fato: o e-mail não sai (task 29, o "Editar contato" mostra o aviso quando falta). */
		temEmail: z.boolean(),
		/** Declarado no cadastro (task 57); nulo para quem não declarou. */
		estadoCivil: z.enum(EstadoCivil).nullable(),
		/** "É o seu primeiro imóvel?", respondido no cadastro (task 84); nulo para quem não respondeu. */
		primeiroImovel: z.boolean().nullable(),
		desdeEm: z.date(),
		etapa: z.enum(ETAPAS_COMERCIAIS),
		/**
		 * A jornada foi bloqueada pelo bureau antes da task 58, e o lead dela espera a liberação: a negociação
		 * não abre. O lead vivo sozinho não trava desde a task 60 (é a porta de entrada de todo cliente).
		 */
		creditoPendente: z.boolean(),
		/** O cliente do app ainda não passou da pré-aprovação (task 29, frente 4; plano P5). */
		preAprovacaoPendente: z.boolean(),
	}),
	contagem: z.object({
		interesses: z.number(),
		documentos: z.number(),
		visitas: z.number(),
		historico: z.number(),
	}),
	jornada: z.array(
		z.object({
			passo: z.enum(PASSOS_DA_JORNADA),
			estado: z.enum(['feito', 'atual', 'futuro']),
			em: z.date().nullable(),
			detalhe: z.string().nullable(),
		}),
	),
	responsaveis: z.array(z.object({ papel: z.enum(['CORRETOR', 'CORRESPONDENTE']), nome: z.string() })),
	/** A negociação que conta (a mais recente não cancelada); null sem negociação. */
	negociacaoId: z.string().nullable(),
	/**
	 * Sem negociação que conta, a mais recente cancelada (task 44), para as abas Negociação e
	 * Financiamento. `id` nulo quando quem lê não abre a B08 dela (a do corretor antigo).
	 */
	negociacaoCancelada: z
		.object({ id: z.string().nullable(), unidade: z.string(), canceladaEm: z.date() })
		.nullable(),
	/** A que conta, com o corretor antigo e fora do alcance de quem lê (a entregue, depois da troca de carteira). */
	negociacaoDeOutroCorretor: z.object({ unidade: z.string() }).nullable(),
	unidade: z
		.object({
			empreendimentoId: z.string(),
			empreendimento: z.string(),
			/** Task 93: sem unidade, a preferência de andar; os campos da unidade ficam nulos. */
			preferenciaAndar: z.string().nullable(),
			bloco: z.string().nullable(),
			numero: z.string().nullable(),
			andar: z.number().nullable(),
			quartos: z.number().nullable(),
			metragem: z.string().nullable(),
			valor: z.string().nullable(),
			estado: z.string().nullable(),
		})
		.nullable(),
})

/** A04 · Cliente: a jornada única, do primeiro contato à entrega. */
@injectable()
export class DetalheDoCliente extends Handler<
	typeof DetalheDoClienteInputSchema,
	typeof DetalheDoClienteOutputSchema
> {
	readonly name = 'hub_detalhe_do_cliente'
	readonly auditoria = 'somente-leitura'
	/** O corretor lê o cliente da carteira dele (B16); o administrador, qualquer um. */
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = DetalheDoClienteInputSchema
	readonly outputSchema = DetalheDoClienteOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly provaDeVida: ProvaDeVidaProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		// Fora da carteira responde o mesmo que não existe, como o `ObterCliente`: dizer "é de outro"
		// contaria ao corretor que aquele CPF é cliente da casa.
		const detalhe = await this.leituras.detalheDoCliente(
			input.id,
			quem.papel === Papel.CORRETOR ? quem.id : undefined,
			this.provaDeVida.configurado,
		)
		if (!detalhe) throw new BaseError('CLIENTE_NAO_ENCONTRADO', { id: input.id })
		// Chegar aqui como corretor já é ser o da carteira (a leitura filtrou por ele); o Gerente vê todos.
		const { telefoneCompleto, ...cliente } = detalhe.cliente
		return { ...detalhe, cliente: { ...cliente, telefoneParaContato: telefoneCompleto } }
	}
}
