// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CorretorDoLink } from '@equipe/usecases'
import { Lead } from '@lead/entities'
import { OrigemDoLead } from '@lead/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { TelefoneSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * O WhatsApp copiado do perfil vem com o DDI: "+55 83 99876-5432" (review da #183). Só aqui, na captura,
 * o 55 sai — e só na frente de 12 ou 13 dígitos, que é o número brasileiro com DDI. 55 também é DDD (Rio
 * Grande do Sul): com 10 ou 11 dígitos, o 55 da frente é o DDD e o número fica como veio.
 */
const semDdi = (valor: string) => {
	const digitos = valor.replace(/\D/g, '')
	return (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')
		? digitos.slice(2)
		: digitos
}

/** Texto opcional da UTM: o que vier em branco é ausência, e não um valor. */
const textoDaUtm = z.string().trim().max(120).optional()

export const CapturarLeadInputSchema = z.object({
	/** Os limites do `cliente.nome`: o lead vira cliente quando o CPF chegar. */
	nome: z.string().trim().min(2).max(120),
	/** O WhatsApp, só dígitos com DDD (sem o DDI): é por ele que a DW chama. */
	telefone: z.string().transform(semDdi).pipe(TelefoneSchema),
	/** O canal, que a página deduz do `utm_source` (task 61). */
	origem: z.enum(OrigemDoLead).optional(),
	/** `utm_campaign`. */
	campanha: textoDaUtm,
	/** `utm_content`. */
	anuncio: textoDaUtm,
	/**
	 * A URL por onde a pessoa chegou, com a UTM. Só `http(s)`: o Hub pode mostrá-la como link, e um
	 * `javascript:` gravado aqui viraria um clique perigoso na tela do Gerente.
	 */
	link: z
		.url({ protocol: /^https?$/ })
		.max(2000)
		.optional(),
	/** O `corretor=` da URL: o código do link de um corretor. */
	corretor: z.string().trim().max(16).optional(),
})

/**
 * Nada além do recebido: a página não precisa do id, e dizer se o WhatsApp já estava na fila contaria de
 * fora quem já procurou a DW.
 */
export const CapturarLeadOutputSchema = z.object({
	recebido: z.literal(true),
})

/**
 * A porta da página de captura (task 60; a página é a task 61): o destino de todo anúncio, bio e link de
 * corretor (decisão 3 da supertask de 29/09). Nome e WhatsApp, e de onde a pessoa veio. O lead nasce em
 * `NOVO`, sem cliente (o CPF vem depois), e cai na fila do Gerente, que tria (task 62) e atribui (63).
 *
 * **Público, como o `IdentificarCliente`**, e pelo mesmo motivo com o limite por origem na rota
 * (`handlers/external.ts`). Não emite credencial nenhuma e não lê dado de ninguém: só grava.
 *
 * **O mesmo WhatsApp de novo** (o formulário reenviado, dois cliques) não vira um segundo lead: o
 * repositório devolve o que já estava na fila, com a origem do primeiro (a origem se grava uma vez). A
 * resposta é a mesma nos dois casos.
 *
 * **O corretor do link** é o corretor de origem do lead (o follow-up volta a ele, task 71), não o
 * responsável: o lead sem cliente não tem carteira, e quem atribui é o Gerente. Código que não existe,
 * ou de quem saiu, não impede a captura: o lead fica sem corretor de origem.
 */
@injectable()
export class CapturarLead extends Handler<typeof CapturarLeadInputSchema, typeof CapturarLeadOutputSchema> {
	readonly name = 'capturar_lead'
	readonly auditoria = 'registra'
	/** A pessoa da página não tem conta nem CPF informado. */
	override readonly publico = true
	readonly inputSchema = CapturarLeadInputSchema
	readonly outputSchema = CapturarLeadOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly corretorDoLink: CorretorDoLink,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const { corretorId } = input.corretor
				? await this.corretorDoLink.execute({ codigoCorretor: input.corretor }, { ...ctx, tx })
				: { corretorId: null }

			const recebido = Lead.capturar({
				nome: input.nome,
				telefone: input.telefone,
				origem: input.origem,
				campanha: input.campanha,
				anuncio: input.anuncio,
				link: input.link,
				corretorOrigemId: corretorId,
			})
			const gravado = await this.leads.capturar(recebido, tx)
			const novo = gravado.id.value === recebido.id.value

			// Sem nome, telefone nem link: o contato é dado pessoal, e o link pode carregar o que a pessoa digitou.
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: gravado.id.value,
				clienteId: null,
				dados: {
					novo,
					origem: gravado.origem,
					...(gravado.corretorOrigemId ? { corretorOrigemId: gravado.corretorOrigemId.value } : {}),
				},
			})
			return { recebido: true as const }
		})
	}
}
