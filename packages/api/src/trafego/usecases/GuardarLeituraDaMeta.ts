// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
import { Mes } from '@meta/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { diaDe } from '@trafego/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeitorDeAnuncios, TrafegoRepository } from '@trafego/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

const DIA_MS = 24 * 60 * 60 * 1000
/** A Meta corrige o gasto depois: cada leitura refaz estes dias. */
const DIAS_REFEITOS = 35
/** O alcance do seletor de mês da tela, na primeira leitura. */
const MESES_NA_PRIMEIRA = 12

export const GuardarLeituraDaMetaInputSchema = z.object({})
export const GuardarLeituraDaMetaOutputSchema = z.object({ campanhas: z.number(), dias: z.number() })

/**
 * Lê a conta de anúncios e guarda no banco (task 130.6), tudo ou nada: se a Meta falhar, fica o último dado com a hora
 * dele. `somente-leitura` como as outras rotinas: não muda nada do negócio.
 *
 * Ainda sem rotina que a chame, e fora do registro `real`: falta a chave (spec, "Duas entregas").
 */
@injectable()
export class GuardarLeituraDaMeta extends Handler<
	typeof GuardarLeituraDaMetaInputSchema,
	typeof GuardarLeituraDaMetaOutputSchema
> {
	readonly name = 'guardar_leitura_da_meta'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = GuardarLeituraDaMetaInputSchema
	readonly outputSchema = GuardarLeituraDaMetaOutputSchema

	constructor(
		private readonly leitor: LeitorDeAnuncios,
		private readonly trafego: TrafegoRepository,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()
		const ultima = await this.trafego.ultimaLeitura()
		// conta da última leitura, e não de agora: uma parada longa não deixa buraco no gasto
		const desde = ultima ? diaDe(new Date(ultima.getTime() - DIAS_REFEITOS * DIA_MS)) : primeiroDia(agora)
		const leitura = await this.leitor.ler(desde)
		await this.withTransaction(ctx, tx => this.trafego.guardar(leitura, desde, agora, tx))
		return { campanhas: leitura.campanhas.length, dias: new Set(leitura.gastos.map(g => g.dia)).size }
	}
}

function primeiroDia(agora: Date): string {
	let mes = Mes.doInstante(agora)
	for (let i = 0; i < MESES_NA_PRIMEIRA; i++) mes = mes.anterior()
	return `${mes.texto}-01`
}
