// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { EnvioDoLead } from '@lead/entities'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDoLeadRepository, LeadRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { garantirNaFilaDoGerente } from './filaDoGerente'

export const EnviarLeadInputSchema = z.object({
	/** O lead, pelo caminho (`/leads/:id/envios`). */
	id: z.uuid(),
	corretorId: z.uuid(),
	/**
	 * O responsável que a tela mostra quando o Gerente envia (review da #192), `null` para "sem corretor". O
	 * diálogo aberto sobre uma linha que saiu da lista filtrada fica com o responsável de quando abriu; com
	 * este campo a API recusa o envio que partiu de uma tela velha (`RESPONSAVEL_MUDOU`). Opcional: ausente,
	 * não se confere (o site de antes não o manda).
	 */
	responsavelEsperadoId: z.uuid().nullable().optional(),
})

export const EnviarLeadOutputSchema = z.object({
	envioId: z.string(),
	expiraEm: z.date(),
})

/**
 * O Gerente envia um lead da fila dele a um corretor, que tem 5 minutos para aceitar (task 63, decisão 6
 * da supertask de 29/09). Serve o lead sem responsável e a redistribuição: o aceite muda o responsável,
 * nunca o corretor de origem (decisão 4).
 *
 * Travas, na ordem do repositório (usuário → cliente → lead → envio): o destino com `FOR SHARE` — uma
 * desativação ao mesmo tempo não deixa o envio com conta inativa, como na `EscolherCorrespondente` — e o
 * lead com `FOR UPDATE`, que serializa dois Gerentes enviando o mesmo lead: o segundo vê o envio do
 * primeiro e recebe `ENVIO_EM_ANDAMENTO`. "Um envio vivo por lead" depende do relógio e não cabe num
 * índice; é esta trava que garante.
 */
@injectable()
export class EnviarLead extends Handler<typeof EnviarLeadInputSchema, typeof EnviarLeadOutputSchema> {
	readonly name = 'enviar_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = EnviarLeadInputSchema
	readonly outputSchema = EnviarLeadOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly envios: EnvioDoLeadRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly clientes: ClienteRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const destino = await this.usuarios.findByIdCompartilhado(input.corretorId, tx)
			if (!destino || destino.papel !== Papel.CORRETOR || !destino.ativo) {
				throw new BaseError<ApplicationErrors>('CORRETOR_INVALIDO')
			}

			const lead = await this.leads.findById(input.id, { tipo: 'TODOS' }, tx)
			if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			await garantirNaFilaDoGerente(lead, this.negociacoes, tx)

			/** O responsável: o do cliente (decisão 4) ou, no lead da captura, o do próprio lead. */
			const responsavel = lead.clienteId
				? ((await this.clientes.findById(lead.clienteId.value, tx))?.corretorId?.value ?? null)
				: (lead.responsavelId?.value ?? null)
			/**
			 * Conferido depois das travas e antes de `JA_E_O_RESPONSAVEL`: enviar ao corretor que virou o
			 * responsável enquanto o diálogo estava aberto é a mesma tela velha, e é ela que a recusa diz.
			 * A trava é a do lead: pega o aceite (que a trava) e a troca do responsável da captura, mas não a
			 * transferência de carteira, que muda `cliente.corretor_id` sem travar o lead (terceiro review da
			 * #192). Nessa janela de milissegundos o envio sai; o lead acaba com quem o Gerente escolheu.
			 */
			if (input.responsavelEsperadoId !== undefined && input.responsavelEsperadoId !== responsavel)
				throw new BaseError<ApplicationErrors>('RESPONSAVEL_MUDOU')
			if (responsavel === input.corretorId) throw new BaseError<ApplicationErrors>('JA_E_O_RESPONSAVEL')

			/**
			 * A hora do envio é a de depois das travas (review do Codex na #189): lida antes, o envio que esperou
			 * outro Gerente nascia com parte dos 5 minutos já gastos.
			 */
			const agora = new Date()
			const ultimo = await this.envios.ultimoDoLead(lead.id.value, tx)
			if (ultimo?.aguardando(agora)) throw new BaseError<ApplicationErrors>('ENVIO_EM_ANDAMENTO')

			const envio = EnvioDoLead.enviar({
				leadId: lead.id.value,
				corretorId: input.corretorId,
				enviadoPor: ctx.usuario!.id,
				agora,
			})
			await this.envios.insert(envio, tx)

			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: {
					envioId: envio.id.value,
					corretorId: input.corretorId,
					corretorNome: destino.nome,
					expiraEm: envio.expiraEm.toISOString(),
				},
			})

			return { envioId: envio.id.value, expiraEm: envio.expiraEm }
		})
	}
}
