// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreferenciaRepository } from '@notificacao/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import {
	FREQUENCIAS_EMAIL,
	PREFERENCIA_PADRAO,
	type Preferencia,
	TIPOS_COM_PREFERENCIA,
} from '@shared/notificacao'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * O formato da `G04`: um liga/desliga por tipo e a frequência. `z.record` com chave enum exige os
 * oito tipos configuráveis (`AVISO_LGPD` é obrigatório e fica fora) — a tela sempre manda a lista inteira, e o que faltasse seria desligado sem querer.
 */
export const PreferenciasSchema = z.object({
	emailPorTipo: z.record(z.enum(TIPOS_COM_PREFERENCIA), z.boolean()),
	frequencia: z.enum(FREQUENCIAS_EMAIL),
})

export type Preferencias = z.infer<typeof PreferenciasSchema>

export function paraTela(preferencia: Preferencia): Preferencias {
	const emailPorTipo = Object.fromEntries(
		TIPOS_COM_PREFERENCIA.map(tipo => [tipo, !preferencia.tiposSemEmail.includes(tipo)]),
	) as Preferencias['emailPorTipo']
	return { emailPorTipo, frequencia: preferencia.frequencia }
}

export const VerPreferenciasInputSchema = z.object({})

/** `G04` · Alertas por e-mail, em leitura. Sem nada salvo, devolve o padrão: tudo ligado, na hora. */
@injectable()
export class VerPreferencias extends Handler<typeof VerPreferenciasInputSchema, typeof PreferenciasSchema> {
	readonly name = 'ver_preferencias_de_notificacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = VerPreferenciasInputSchema
	readonly outputSchema = PreferenciasSchema

	constructor(private readonly preferencias: PreferenciaRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const salva = await this.preferencias.buscar(ctx.usuario!.id, ctx.tx)
		return paraTela(salva ?? PREFERENCIA_PADRAO)
	}
}
