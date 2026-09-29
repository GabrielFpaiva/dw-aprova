import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaSerasaRepository } from '@credito/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const LiberarContinuacaoInputSchema = z.object({
	id: z.uuid(),
	motivo: z.string().min(1),
})

export const LiberarContinuacaoOutputSchema = z.object({
	estado: z.enum(EstadoLead),
})

/**
 * O corretor destrava a continuação na mão. Não pede aprovação a ninguém, mas o motivo é
 * obrigatório e fica gravado com autor e data, na linha do lead e em `evento_auditoria` —
 * esta, sim, à prova de adulteração: o trigger append-only barra até a role da API.
 *
 * Lead e jornada mudam na mesma transação: metade disso é pior que nada. Lead recuperado com
 * jornada travada deixa o cliente olhando uma tela dizendo que ele não pode continuar.
 *
 * Dois pontos de partida da jornada: o bloqueio do bureau (`BLOQUEADO_CORRETOR`, o caminho de
 * sempre) e a consulta que nunca respondeu (`CPF_INFORMADO` com a consulta esgotada, o lead que o
 * `AbrirLead` aceita desde a consulta de crédito). Abaixo do teto a reconsulta ainda pode
 * responder, e liberar antes dela é recusado como antes.
 */
@injectable()
export class LiberarContinuacao extends Handler<
	typeof LiberarContinuacaoInputSchema,
	typeof LiberarContinuacaoOutputSchema
> {
	readonly name = 'liberar_continuacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = LiberarContinuacaoInputSchema
	readonly outputSchema = LiberarContinuacaoOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly jornadaRepository: JornadaRepository,
		private readonly clienteRepository: ClienteRepository,
		private readonly consultas: ConsultaSerasaRepository,
		private readonly bureau: ConsultaCreditoProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/**
			 * O escopo entra na busca, e não num `if` depois dela: o corretor libera lead da
			 * própria carteira, e lead de outro responde o mesmo que lead que não existe.
			 * Carimbar `liberadoPor` no cliente alheio é justamente o rastro que mentiria.
			 */
			const lead = await this.leadRepository.findById(input.id, escopoDe(ctx.usuario!), transaction)
			if (!lead) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}

			/** `autorizar` já garantiu a sessão; o id do autor vem dela, nunca da entrada. */
			lead.liberar({ motivo: input.motivo, usuarioId: ctx.usuario!.id })

			const jornada = await this.jornadaRepository.findByClienteId(lead.clienteId.value, transaction)
			let semConsulta = false
			let jornadaJaLiberada = false
			if (jornada?.estado === EstadoJornada.CPF_INFORMADO) {
				/**
				 * A consulta ainda pode responder: só com o teto esgotado, ou com o bureau desligado
				 * depois do cadastro (nada vai responder; review da #158), a liberação vem antes dela.
				 */
				const cliente = await this.clienteRepository.findById(lead.clienteId.value, transaction)
				const pendente = cliente ? await this.consultas.findPendente(cliente.cpf.value, transaction) : null
				if (this.bureau.configurado && !pendente?.esgotou()) {
					throw new BaseError<ApplicationErrors>('JORNADA_NAO_BLOQUEADA')
				}
				jornada.liberadaSemConsulta()
				semConsulta = true
				await this.jornadaRepository.save(jornada, transaction)
			} else if (jornada && jornada.estado !== EstadoJornada.BLOQUEADO_CORRETOR) {
				/**
				 * A jornada já passou do crédito: o bureau aprovou enquanto o lead estava encerrado, e o
				 * lead, pulado, foi reaberto depois (review da #158). Não há o que destravar: libera só o
				 * lead, e a auditoria diz que a jornada já estava liberada.
				 */
				jornadaJaLiberada = true
			} else if (jornada) {
				jornada.liberadaPeloCorretor()
				await this.jornadaRepository.save(jornada, transaction)
			} else {
				/**
				 * Sem jornada, só é legítimo para o cliente do cadastro manual (A14, `origem = HUB`): ele
				 * não passa pelo app, não há o que destravar, e recuperar é só o lead.
				 *
				 * Para o cliente do app é inconsistência de dados — o lead dele nasce de uma jornada
				 * bloqueada, e jornada não é apagada. Gravar o lead assim mesmo parece gentil com o
				 * corretor e é o pior dos dois: `RECUPERADO` é terminal, então aquele lead nunca mais
				 * pode ser liberado e o cliente fica travado para sempre. Falhar mantém o lead no estado
				 * anterior: alguém investiga, conserta o dado, e a operação é repetida.
				 */
				const cliente = await this.clienteRepository.findById(lead.clienteId.value, transaction)
				if (cliente?.origem !== 'HUB') {
					throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA', {
						leadId: lead.id.value,
						clienteId: lead.clienteId.value,
					})
				}
			}

			await this.leadRepository.save(lead, transaction)
			// O rastro do próprio lead continua (`motivo_liberacao`): regras o leem. O evento é o
			// que a auditoria consulta — decisão de 18/09, spec de auditoria.
			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId.value,
				dados: {
					motivo: lead.motivoLiberacao ?? input.motivo,
					semConsulta,
					...(jornadaJaLiberada ? { jornadaJaLiberada } : {}),
				},
			})

			return { estado: lead.estado }
		})
	}
}
