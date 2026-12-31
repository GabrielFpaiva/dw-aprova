// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { DIA_MS, Relogio } from '@hub/objects'
import { Mes } from '@meta/objects'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { diaDe, montarTrafego } from '@trafego/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { TrafegoRepository } from '@trafego/repositories'
import { injectable } from 'tsyringe-neo'
import { ZodError, z } from 'zod'

export const TrafegoDoGerenteInputSchema = z.object({
	/** `AAAA-MM`; sem ele, o mês corrente de Fortaleza. */
	mes: z.string().refine(Mes.ehValido, 'mês no formato AAAA-MM').optional(),
	/** O id da campanha na Meta, ou `NAO_IDENTIFICADA`. */
	campanha: z.string().max(32).optional(),
})

const numeros = {
	/** Centavos. Nulo quando não se sabe. */
	investido: z.number().nullable(),
	contatos: z.number(),
	leads: z.number(),
	visitas: z.number(),
	contratos: z.number(),
	custoPorLead: z.number().nullable(),
	custoPorVisita: z.number().nullable(),
	custoPorContrato: z.number().nullable(),
}

export const TrafegoDoGerenteOutputSchema = z.object({
	/** O instante da leitura: a tela mede a idade do dado por ele, e não pelo relógio do aparelho. */
	agora: z.date(),
	mes: z.string(),
	/** A última leitura da Meta; nula antes da primeira. */
	lidaEm: z.date().nullable(),
	noAr: z.number(),
	total: z.object(numeros),
	/** Centavos das campanhas de WhatsApp, que os custos do total não contam. */
	foraDoCusto: z.number(),
	campanhas: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			noAr: z.boolean(),
			imagem: z.string().nullable(),
			...numeros,
		}),
	),
	porDia: z.array(z.object({ dia: z.string(), duda: z.number(), pagina: z.number() })),
	opcoes: z.array(z.object({ id: z.string(), nome: z.string() })),
})

/** `GET /hub/gerente/trafego` (task 130.6): o que cada campanha gastou e trouxe. Só a Gerente. */
@injectable()
export class TrafegoDoGerente extends Handler<
	typeof TrafegoDoGerenteInputSchema,
	typeof TrafegoDoGerenteOutputSchema
> {
	readonly name = 'hub_trafego_do_gerente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = TrafegoDoGerenteInputSchema
	readonly outputSchema = TrafegoDoGerenteOutputSchema

	constructor(
		private readonly trafego: TrafegoRepository,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		const agora = this.relogio.agora()
		const corrente = Mes.doInstante(agora)
		const mes = input.mes ? Mes.de(input.mes) : corrente
		// o schema não vê o relógio
		if (corrente.antesDe(mes))
			throw new ZodError([{ code: 'custom', path: ['mes'], message: 'mês no futuro', input: input.mes }])
		const fatos = await this.trafego.fatos(mes)
		return { agora, mes: mes.texto, ...montarTrafego(fatos, diasDoMes(mes, agora), input.campanha) }
	}
}

/** Do dia 1º a hoje, ou ao fim do mês que passou. */
function diasDoMes(mes: Mes, agora: Date): string[] {
	const { inicio, fim } = mes.intervalo()
	const dias: string[] = []
	for (let t = inicio.getTime(); t < fim.getTime() && t <= agora.getTime(); t += DIA_MS)
		dias.push(diaDe(new Date(t)))
	return dias
}
