import { atendimentoLigado } from '@atendimento/ligado'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import {
	DESFECHOS_DA_CONVERSA,
	type DesfechoDaConversa,
	painelDaDuda,
	quemEsperaAEquipe,
	Relogio,
} from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Mes } from '@meta/objects'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { ZodError, z } from 'zod'

export const DudaDoGerenteInputSchema = z.object({
	/** `AAAA-MM`; sem ele, o mês corrente de Fortaleza. */
	mes: z.string().refine(Mes.ehValido, 'mês no formato AAAA-MM').optional(),
})

export const DudaDoGerenteOutputSchema = z.object({
	/** O instante da leitura: a tela conta a espera por ele, e não pelo relógio do aparelho. */
	agora: z.date(),
	mes: z.string(),
	/** A chave da gerente. */
	ligada: z.boolean(),
	/** A trava geral (`ATENDIMENTO_LIGADO`): falsa, a chave não se mexe. */
	ligadaNoServidor: z.boolean(),
	conversas: z.number(),
	primeiraRespostaSegundos: z.number().nullable(),
	foraDoHorario: z.number(),
	viraramLead: z.number(),
	porHora: z.array(z.number()).length(24),
	desfechos: z.object(
		Object.fromEntries(DESFECHOS_DA_CONVERSA.map(d => [d, z.number()])) as Record<
			DesfechoDaConversa,
			z.ZodNumber
		>,
	),
	/** De agora, em qualquer mês. */
	esperando: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			username: z.string().nullable(),
			motivo: z.string(),
			desde: z.date(),
		}),
	),
})

/** `GET /hub/gerente/duda` (task 130.5): o que a Duda fez no Direct e quem espera a equipe. Só a Gerente. */
@injectable()
export class DudaDoGerente extends Handler<
	typeof DudaDoGerenteInputSchema,
	typeof DudaDoGerenteOutputSchema
> {
	readonly name = 'hub_duda_do_gerente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DudaDoGerenteInputSchema
	readonly outputSchema = DudaDoGerenteOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		const agora = this.relogio.agora()
		const corrente = Mes.doInstante(agora)
		const mes = input.mes ? Mes.de(input.mes) : corrente
		if (corrente.antesDe(mes))
			throw new ZodError([{ code: 'custom', path: ['mes'], message: 'mês no futuro', input: input.mes }])
		const { conversas, ligada } = await this.leituras.dudaDoGerente()
		return {
			agora,
			mes: mes.texto,
			ligada,
			ligadaNoServidor: atendimentoLigado(),
			...painelDaDuda(conversas, mes, agora),
			esperando: quemEsperaAEquipe(conversas),
		}
	}
}
