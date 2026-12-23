// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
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
import { assumirOLead } from './assumirOLead'
import { garantirQueNaoFoiRetirado } from './envioRetirado'
import { garantirNaFilaDoGerente } from './filaDoGerente'

export const AceitarLeadInputSchema = z.object({
	/** O envio, pelo caminho (`/leads/envios/:id/aceite`). */
	id: z.uuid(),
})

export const AceitarLeadOutputSchema = z.object({
	leadId: z.string(),
	/** Nulo no lead da captura, que ainda não tem cliente. */
	clienteId: z.string().nullable(),
})

/**
 * O corretor aceita o lead que o Gerente enviou (task 63), dentro dos 5 minutos. Vira o responsável: no
 * cliente (`cliente.corretor_id`, com o vivo dele — interesses e visitas agendadas —, como a transferência
 * da carteira faz com um cliente só) ou, no lead da captura, no próprio lead. O lead não muda de estado
 * nem de "esperando desde": a pessoa espera há o mesmo tempo.
 *
 * Travas, na ordem do repositório (usuário → cliente → lead → envio): o próprio corretor com `FOR SHARE`
 * (uma desativação ao mesmo tempo não o deixa inativo com o cliente novo); o cliente, recurso comum com a
 * negociação que o corretor antigo abre ao mesmo tempo (#151) — quem chega depois dela a vê e recebe
 * `LEAD_FORA_DA_FILA`; o lead, que serializa com um envio novo; e o envio, que serializa com a recusa.
 *
 * O cliente é travado com `FOR NO KEY UPDATE` (`travarSemChave`), e não `FOR UPDATE`: o "Agendar visita" do
 * corretor antigo trava o interesse e insere a visita, cuja FK pede `KEY SHARE` no cliente; com `FOR UPDATE`
 * aqui, e o aceite reescrevendo o interesse depois, era deadlock. A trava ainda espera a negociação e o lead
 * que se abrem (`FOR UPDATE`, #151). Quem esperou este aceite relê o alcance depois da trava (review da #189).
 */
@injectable()
export class AceitarLead extends Handler<typeof AceitarLeadInputSchema, typeof AceitarLeadOutputSchema> {
	readonly name = 'aceitar_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AceitarLeadInputSchema
	readonly outputSchema = AceitarLeadOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly envios: EnvioDoLeadRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly clientes: ClienteRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly carteira: CarteiraDoCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const corretorId = ctx.usuario!.id

			/** Envio de outro corretor responde como envio que não existe: não se conta que existe. */
			const eu = await this.usuarios.findByIdCompartilhado(corretorId, tx)
			const visto = await this.envios.findById(input.id, tx)
			// a gerente aceita o envio de outra gerente pelo modo corretor (a rota é só de CORRETOR, pelo papel efetivo)
			const podeTerCarteira = eu?.papel === Papel.CORRETOR || eu?.papel === Papel.GERENTE
			if (!eu?.ativo || !podeTerCarteira || !visto || visto.corretorId.value !== corretorId) {
				throw new BaseError<ApplicationErrors>('ENVIO_NAO_ENCONTRADO')
			}

			/** O cliente do lead, lido sem trava para travar na ordem; conferido de novo com o lead travado. */
			const clienteId = (await this.leads.findByIdNoEscopo(visto.leadId.value, tx))?.clienteId?.value ?? null
			if (clienteId) await this.clientes.travarSemChave(clienteId, tx)
			const lead = await this.leads.findById(visto.leadId.value, { tipo: 'TODOS' }, tx)
			const envio = await this.envios.findByIdTravado(input.id, tx)
			if (!lead || !envio) throw new BaseError<ApplicationErrors>('ENVIO_NAO_ENCONTRADO')
			/**
			 * O lead da captura que ganhou cliente enquanto o aceite esperava (o vínculo da task 75): o cliente não
			 * foi travado, e o responsável iria para o lugar errado. O vínculo recusa envio aguardando, então só
			 * chega aqui com os relógios de duas instâncias discordando no limite do prazo.
			 */
			if ((lead.clienteId?.value ?? null) !== clienteId) {
				throw new BaseError<ApplicationErrors>('LEAD_FORA_DA_FILA')
			}

			/** O prazo conferido com a hora de depois das travas: o aceite que esperou além dele não vale (review do Codex na #189). */
			const agora = new Date()
			await garantirQueNaoFoiRetirado(envio, agora, this.envios, tx)
			envio.aceitar(agora)
			await garantirNaFilaDoGerente(lead, this.negociacoes, tx)
			await this.envios.save(envio, tx)

			const { deId } = await assumirOLead(lead, clienteId, corretorId, this.carteira, this.leads, tx)

			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId,
				dados: { envioId: envio.id.value, deId },
			})

			return { leadId: lead.id.value, clienteId }
		})
	}
}
