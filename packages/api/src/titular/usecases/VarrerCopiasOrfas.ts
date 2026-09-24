// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage, REMOCAO_MAXIMA } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

const PREFIXO = 'copia/'

export const VarrerCopiasOrfasInputSchema = z.object({
	/** Só arquivo criado antes disto: o que acabou de subir pode estar esperando o commit. */
	limite: z.coerce.date(),
})

export const VarrerCopiasOrfasOutputSchema = z.object({ removidas: z.number().int() })

/**
 * Recolhe do bucket de cópias o arquivo que nenhum pedido aponta: a geração que subiu e cujo
 * registro falhou, a remoção depois da expiração que não deu certo. Sem isto, uma cópia completa
 * dos dados de um titular ficaria guardada sem prazo — o contrário do que a guarda de 7 dias promete.
 *
 * `somente-leitura` porque não escreve nada do negócio: só apaga arquivo que o banco já esqueceu.
 */
@injectable()
export class VarrerCopiasOrfas extends Handler<
	typeof VarrerCopiasOrfasInputSchema,
	typeof VarrerCopiasOrfasOutputSchema
> {
	readonly name = 'varrer_copias_orfas'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = VarrerCopiasOrfasInputSchema
	readonly outputSchema = VarrerCopiasOrfasOutputSchema

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly copias: CopiaStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], _ctx: ExecutionContext): Promise<this['output']> {
		const orfas: string[] = []
		// O primeiro nível são as pastas, uma por pedido; o segundo, os arquivos de cada geração.
		for (const pasta of await this.copias.listar(PREFIXO)) {
			const pedido = z.uuid().safeParse(pasta.nome).success ? await this.pedidos.findById(pasta.nome) : null
			const copia = pedido?.props().copia
			const vivas = new Set(copia ? [copia.chavePdf, copia.chaveZip] : [])
			for (const arquivo of await this.copias.listar(`${PREFIXO}${pasta.nome}/`)) {
				const chave = `${PREFIXO}${pasta.nome}/${arquivo.nome}`
				const antigo = arquivo.criadoEm !== null && arquivo.criadoEm.getTime() < input.limite.getTime()
				if (antigo && !vivas.has(chave)) orfas.push(chave)
			}
		}
		// Em lotes: o storage recusa mais de `REMOCAO_MAXIMA` caminhos por remoção, e sem lote um
		// bucket com muitos órfãos faria a varredura falhar todo dia, para sempre.
		for (let inicio = 0; inicio < orfas.length; inicio += REMOCAO_MAXIMA) {
			await this.copias.remover(orfas.slice(inicio, inicio + REMOCAO_MAXIMA))
		}
		return { removidas: orfas.length }
	}
}
