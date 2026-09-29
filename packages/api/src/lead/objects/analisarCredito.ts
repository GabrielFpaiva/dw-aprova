import { ResultadoConsulta } from '@credito/enums'
import type { ConsultarCredito } from '@credito/usecases'
import type { AplicarResultadoDeCredito } from '@jornada/usecases'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { codigoDoErro } from '@titular/objects'

/** O que a análise deu, para a tela: `PENDENTE` é o bureau sem resposta, com o "Tentar de novo". */
export type CreditoDoLead = 'LIBERADO' | 'BLOQUEADO' | 'PENDENTE'

/**
 * A análise de crédito do lead do Hub (task 18): o mesmo par do app (`AvaliarCreditoDaJornada`), a
 * consulta e depois o resultado na jornada, que libera o lead aprovado e deixa o reprovado na fila.
 * Chamada **depois do commit** de quem a pede: a consulta não segura transação nenhuma, e o
 * `ConsultarCredito` recusa rodar dentro de uma.
 *
 * O bureau fora do ar já volta como `FALHOU`, e a rotina (`ReconsultarCreditoPendente`) reconsulta.
 * Outra falha aqui não desfaz o que já foi gravado: vira `PENDENTE`, com o código no log (sem o CPF),
 * e o "Tentar de novo" da B02 repete.
 */
export async function analisarCredito(
	consultar: ConsultarCredito,
	aplicar: AplicarResultadoDeCredito,
	pedido: { cpf: string; clienteId: string; consentimento?: true },
	ctx: ExecutionContext,
): Promise<CreditoDoLead> {
	try {
		const { resultado } = await consultar.execute(
			{ cpf: pedido.cpf, consentimento: pedido.consentimento },
			ctx,
		)
		if (resultado === ResultadoConsulta.FALHOU) return 'PENDENTE'
		await aplicar.execute({ clienteId: pedido.clienteId, resultado }, ctx)
		return resultado === ResultadoConsulta.LIBERADO ? 'LIBERADO' : 'BLOQUEADO'
	} catch (erro) {
		console.error('lead: falha na análise de crédito', {
			clienteId: pedido.clienteId,
			codigo: codigoDoErro(erro),
		})
		return 'PENDENTE'
	}
}
