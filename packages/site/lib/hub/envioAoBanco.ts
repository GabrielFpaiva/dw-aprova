import { ErroDaApi } from './api'
import { data, dataDigitada } from './formatar'

/** O `max(200)` do `protocolo` em `RegistrarEnvioACaixa` (API), contado depois do trim, como lá. */
export const PROTOCOLO_MAXIMO = 200

export type PedidoDeEnvio =
	| { corpo: { protocolo: string; enviadoEm: string } }
	| { erro: string; campo: 'protocolo' | 'data' }

/** "29/09/2026": o dia civil de Fortaleza, o padrão do campo da data. */
export function hojeDigitado(agora = new Date()): string {
	return data(agora)
}

/** A data enquanto se digita: só dígitos, com as barras no lugar ("29092026" → "29/09/2026"). */
export function mascararData(texto: string): string {
	const d = texto.replace(/\D/g, '').slice(0, 8)
	return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/')
}

/**
 * O corpo de `POST /processos-caixa/:id/envio` (C02 · Registrar envio), validado antes de chamar a API.
 *
 * A API aceita qualquer data (`z.coerce.date()`), então quem barra o envio no futuro é a tela. Como no
 * `recebimento.ts`, `dataDigitada` devolve o meio-dia de Fortaleza, que de manhã ainda é futuro: hoje
 * vai com o instante do registro, e outro dia com o meio-dia dele, longe da virada em qualquer fuso.
 */
export function corpoDoEnvio(protocolo: string, quando: string, agora = new Date()): PedidoDeEnvio {
	const p = protocolo.trim()
	if (!p) return { erro: 'Escreva o protocolo que o banco deu ao envio.', campo: 'protocolo' }
	if (p.length > PROTOCOLO_MAXIMO)
		return { erro: `O protocolo tem no máximo ${PROTOCOLO_MAXIMO} caracteres.`, campo: 'protocolo' }
	const dia = dataDigitada(quando)
	if (!dia) return { erro: 'Data inválida. Use dd/mm/aaaa.', campo: 'data' }
	const hoje = dataDigitada(hojeDigitado(agora)) as Date
	if (dia.getTime() > hoje.getTime())
		return { erro: 'A data do envio não pode ser depois de hoje.', campo: 'data' }
	const enviadoEm = dia.getTime() === hoje.getTime() ? agora : dia
	return { corpo: { protocolo: p, enviadoEm: enviadoEm.toISOString() } }
}

const MUDOU =
	'O processo mudou de etapa enquanto isso. A tela já foi atualizada: confira antes de tentar de novo.'

/** Os erros das ações da C02 (envio, avançar e reenviar) que têm o que dizer além do genérico. */
const MENSAGEM: Record<string, string> = {
	PROTOCOLO_JA_USADO:
		'Esse protocolo já está registrado em outro processo. Confira o número que o banco deu.',
	TRANSICAO_DE_PROCESSO_INVALIDA: MUDOU,
	CORRECAO_EM_ABERTO:
		'A correção pedida ao corretor ainda está em aberto: o processo só volta para análise quando ele resolver.',
	NEGOCIACAO_ENCERRADA: 'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
	PROCESSO_NAO_ENCONTRADO: 'Este processo não está mais com você. Volte para a lista de financiamentos.',
	ENTRADA_INVALIDA: 'Confira o protocolo e a data do envio e tente de novo.',
}

/** O texto de um erro de ação da C02; o que não tem texto próprio fica com a `generica` de quem chamou. */
export function mensagemDoErroDoProcesso(erro: unknown, generica: string): string {
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? generica) : generica
}
