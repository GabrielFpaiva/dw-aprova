import type { ApplicationErrors } from '@lead/errors'
import { proximaAbertura } from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository } from '@lead/repositories'
import type { AuthErrors } from '@shared/auth'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** As escolhas do selo da barra e da tela da equipe: pausar 1 hora, pausar até a próxima abertura, ou voltar. */
export const OPCOES_DA_PAUSA = ['UMA_HORA', 'ATE_AMANHA', 'VOLTAR'] as const

export const DefinirPausaNaDistribuicaoInputSchema = z.object({
	/** O próprio corretor, ou os corretores marcados pela gerente (a ação em lote da equipe). */
	ids: z.array(z.uuid()).min(1).max(200),
	opcao: z.enum(OPCOES_DA_PAUSA),
})

export const DefinirPausaNaDistribuicaoOutputSchema = z.object({
	pessoas: z.array(z.object({ id: z.string(), pausadaAte: z.date().nullable() })),
})

const UMA_HORA_MS = 60 * 60 * 1000

/**
 * A pausa na distribuição automática dos leads (plano de 21/12). Corretor ativo recebe por padrão; a pausa é a exceção,
 * sempre com hora para acabar: 1 hora, ou até a próxima abertura ("até amanhã"). Voltar termina a pausa agora, inclusive
 * a automática (a de quem perdeu envios seguidos).
 *
 * O corretor mexe só na própria pausa, pelo selo da barra. A gerente pausa e volta qualquer corretor, um ou vários, na
 * tela da equipe; a pausa dela fica marcada como dela (`GERENTE`).
 *
 * Pausar não tira o envio que já chegou: ele vale até o prazo, e o corretor ainda aceita ou recusa. Só não chega outro.
 */
@injectable()
export class DefinirPausaNaDistribuicao extends Handler<
	typeof DefinirPausaNaDistribuicaoInputSchema,
	typeof DefinirPausaNaDistribuicaoOutputSchema
> {
	readonly name = 'definir_pausa_na_distribuicao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = DefinirPausaNaDistribuicaoInputSchema
	readonly outputSchema = DefinirPausaNaDistribuicaoOutputSchema

	constructor(private readonly distribuicao: DistribuicaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const ids = [...new Set(input.ids)]
		const daGerente = quem.papel === Papel.GERENTE
		if (!daGerente && (ids.length !== 1 || ids[0] !== quem.id)) {
			throw new BaseError<AuthErrors>('NAO_AUTORIZADO', { usecase: this.name })
		}
		return this.withTransaction(ctx, async tx => {
			const agora = new Date()
			const pessoas = await this.distribuicao.pessoasTravadas(ids, tx)
			if (pessoas.length !== ids.length) throw new BaseError<ApplicationErrors>('PESSOA_FORA_DO_RODIZIO')
			const regras = await this.distribuicao.regras(tx)
			const ate =
				input.opcao === 'VOLTAR'
					? null
					: input.opcao === 'UMA_HORA'
						? new Date(agora.getTime() + UMA_HORA_MS)
						: proximaAbertura(agora, regras)
			const saida: { id: string; pausadaAte: Date | null }[] = []
			for (const p of pessoas) {
				const estavaPausada = !!p.pausadaAte && p.pausadaAte.getTime() > agora.getTime()
				if (ate) await this.distribuicao.pausar(p.id, daGerente ? 'GERENTE' : 'CORRETOR', agora, ate, tx)
				else await this.distribuicao.voltar(p.id, agora, tx)
				await this.auditar(tx, ctx, {
					entidade: 'usuario',
					entidadeId: p.id,
					clienteId: null,
					dados: {
						opcao: input.opcao,
						pausadaAte: ate?.toISOString() ?? null,
						estavaPausada,
						...(estavaPausada ? { pausadaPor: p.pausadaPor } : {}),
					},
				})
				saida.push({ id: p.id, pausadaAte: ate })
			}
			return { pessoas: saida }
		})
	}
}
