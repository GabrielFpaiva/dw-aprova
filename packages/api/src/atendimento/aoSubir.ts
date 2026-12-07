import { erroParaOLog } from '@shared/log/erroParaOLog'
import type { Atendente } from './Atendente'
import type { AvisoAoResponsavel } from './AvisoAoResponsavel'

/**
 * O que a Duda faz quando a API sobe (o Render reinicia a cada merge). Com a chave ligada, retoma quem escreveu na
 * última hora e ficou sem resposta. Sempre, ligada ou não, manda de novo o e-mail ao Gabriel das passagens das últimas
 * 24 h: a Duda desligada depois de uma passagem não pode perder o aviso (Codex na #417). Nunca lança.
 */
export async function aoSubir({
	atendente,
	aviso,
	ligado,
}: {
	atendente: Atendente
	aviso: AvisoAoResponsavel
	ligado: boolean
}): Promise<void> {
	await Promise.all([
		ligado
			? atendente
					.retomar()
					.then(quantas => quantas && console.log(`[atendimento] ${quantas} conversa(s) retomada(s)`))
					.catch(erro => console.error(`[atendimento] retomada falhou\n${erroParaOLog(erro)}`))
			: null,
		aviso
			.reenviarPendentes()
			.then(quantas => quantas && console.log(`[atendimento] ${quantas} aviso(s) ao Gabriel conferido(s)`))
			.catch(erro => console.error(`[atendimento] reenvio dos avisos falhou\n${erroParaOLog(erro)}`)),
	])
}
