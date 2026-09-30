// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { TriagemDoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
import { exigirNaFilaDoGerente } from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const TriarLeadInputSchema = z.object({
	id: z.uuid(),
	triagem: z.enum(TriagemDoLead),
	/** Obrigatória no `OUTRO` (a entidade confere); nas outras, uma nota opcional. O limite é o da coluna. */
	descricao: z.string().max(500).nullish(),
})

export const TriagemGravadaSchema = z.object({
	triagem: z.enum(TriagemDoLead),
	triagemDescricao: z.string().nullable(),
	triadaEm: z.date(),
})

/**
 * A triagem do lead (task 62, decisão 5 da supertask de 29/09). O Gerente tria qualquer lead; o
 * correspondente, só o que o Gerente delegou a ele — os outros respondem "não encontrado", como a
 * carteira alheia responde ao corretor. Triar encerra a delegação.
 *
 * Grava pelo `salvarTriagem`, que não toca em `updated_at`: triar não é contato, e a espera da fila
 * (A02, B02, fila do dia) segue contando.
 *
 * O correspondente lê a própria linha com `FOR SHARE` antes do lead (review da #187). Gravar
 * `triada_por` toma `FOR KEY SHARE` nela (é FK para `usuario`), e a saída ou a troca de papel dele
 * trava essa linha antes de devolver as triagens: travar o lead primeiro fecharia o círculo. Na ordem
 * da `DelegarTriagem` (usuário, depois lead), a triagem espera a saída e responde "não encontrado".
 * E só o lead que ainda está na fila (`exigirNaFilaDoGerente`): a C01 velha não tria o que saiu dela.
 * O Gerente tria qualquer um: a triagem dele não deixa nada preso.
 */
@injectable()
export class TriarLead extends Handler<typeof TriarLeadInputSchema, typeof TriagemGravadaSchema> {
	readonly name = 'triar_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRESPONDENTE] as const
	readonly inputSchema = TriarLeadInputSchema
	readonly outputSchema = TriagemGravadaSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly usuarioRepository: UsuarioRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario!
		return this.withTransaction(ctx, async transaction => {
			if (usuario.papel === Papel.CORRESPONDENTE) {
				const eu = await this.usuarioRepository.findByIdCompartilhado(usuario.id, transaction)
				if (!eu?.ativo || eu.papel !== Papel.CORRESPONDENTE) {
					throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
				}
			}

			/** Travado (`FOR UPDATE`): um "Retomar" do Gerente ao mesmo tempo espera, ou é esperado. */
			const lead = await this.leadRepository.findById(input.id, { tipo: 'TODOS' }, transaction)
			const delegadaAQuemTria = lead?.triagemDelegadaA?.value === usuario.id
			if (!lead || (usuario.papel === Papel.CORRESPONDENTE && !delegadaAQuemTria)) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}
			if (usuario.papel === Papel.CORRESPONDENTE)
				await exigirNaFilaDoGerente(lead, this.negociacoes, transaction)

			lead.triar({ triagem: input.triagem, descricao: input.descricao, usuarioId: usuario.id })
			await this.leadRepository.salvarTriagem(lead, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: { triagem: input.triagem, delegada: delegadaAQuemTria },
			})

			return {
				triagem: input.triagem,
				triagemDescricao: lead.triagemDescricao,
				triadaEm: lead.triadaEm as Date,
			}
		})
	}
}
