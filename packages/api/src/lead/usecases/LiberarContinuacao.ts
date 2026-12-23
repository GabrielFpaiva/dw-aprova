import { escopoDe } from '@cliente/objects'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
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
 * Dois pontos de partida da jornada: o bloqueio do bureau (`BLOQUEADO_CORRETOR`, de antes da task 58)
 * e a jornada parada em `CPF_INFORMADO`. Desde a task 58 (o Serasa saiu do fluxo) nenhuma consulta
 * vai responder, então a segunda se libera sem esperar, com ou sem o teto de tentativas. São os dois
 * casos em que a B02 oferece o "Liberar" (`podeLiberar`); sem jornada, a resposta é `NADA_A_LIBERAR`.
 */
@injectable()
export class LiberarContinuacao extends Handler<
	typeof LiberarContinuacaoInputSchema,
	typeof LiberarContinuacaoOutputSchema
> {
	readonly name = 'liberar_continuacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = LiberarContinuacaoInputSchema
	readonly outputSchema = LiberarContinuacaoOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly jornadaRepository: JornadaRepository,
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
			if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			/**
			 * O lead da captura (task 60) não tem cliente nem jornada: não há bloqueio a desfazer. Desde a task
			 * 63 ele entra na carteira do responsável que o aceitou, e a resposta é a do lead sem jornada
			 * (abaixo); a B02 não oferece o botão (`podeLiberar`).
			 */
			const clienteId = lead.clienteId?.value
			if (!clienteId) throw new BaseError<ApplicationErrors>('NADA_A_LIBERAR')

			/** `autorizar` já garantiu a sessão; o id do autor vem dela, nunca da entrada. */
			lead.liberar({ motivo: input.motivo, usuarioId: ctx.usuario!.id })

			/**
			 * Travada: o app (`AvaliarCreditoDaJornada`, pelo `LiberarJornadaSemConsulta`) grava a mesma
			 * jornada, e quem chega segundo tem de ver o que o primeiro gravou (review da #177). A ordem
			 * é lead → jornada; o app trava só a jornada, e ninguém trava jornada → lead desde a task 58.
			 */
			const jornada = await this.jornadaRepository.findByClienteIdForUpdate(clienteId, transaction)
			let semConsulta = false
			let jornadaJaLiberada = false
			if (jornada?.estado === EstadoJornada.CPF_INFORMADO) {
				// Nenhuma consulta vai responder (task 58): a liberação não espera a reconsulta.
				jornada.liberadaSemConsulta()
				semConsulta = true
				await this.jornadaRepository.save(jornada, transaction)
			} else if (jornada && jornada.estado !== EstadoJornada.BLOQUEADO_CORRETOR) {
				/**
				 * A jornada já passou do crédito: o app a tirou de `CPF_INFORMADO` (task 58), ou o bureau
				 * aprovou com o lead encerrado, antes (review da #158). Não há o que destravar: libera só
				 * o lead, e a auditoria diz que a jornada já estava liberada.
				 */
				jornadaJaLiberada = true
			} else if (jornada) {
				jornada.liberadaPeloCorretor()
				await this.jornadaRepository.save(jornada, transaction)
			} else {
				/**
				 * Sem jornada não há o que liberar (review da #183). Desde a task 60 todo cliente nasce com lead
				 * — o do cadastro manual sem jornada, e o do app também até a task 29, frente 3, que a cria na
				 * verificação do código — e o lead vivo não segura mais a negociação (`exigirCreditoLiberado`).
				 * Liberar levaria o lead a `RECUPERADO`, terminal, sem destravar nada: nenhuma transição sai dele
				 * (nem contato, nem encerramento), e os recuperados do Gerente (`recuperadosNoMes`, a taxa sobre os
				 * contatados) contariam uma recuperação que não houve. A fila do Gerente o mantém
				 * (`ESTADOS_DA_FILA` inclui `RECUPERADO`), mas como já recuperado. A B02 não oferece o botão
				 * (`podeLiberar`, na mesma régua); quem chega aqui assim mesmo leva a resposta de negócio, e
				 * nada é gravado.
				 */
				throw new BaseError<ApplicationErrors>('NADA_A_LIBERAR')
			}

			await this.leadRepository.save(lead, transaction)
			// O rastro do próprio lead continua (`motivo_liberacao`): regras o leem. O evento é o
			// que a auditoria consulta — decisão de 18/09, spec de auditoria.
			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: clienteId,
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
