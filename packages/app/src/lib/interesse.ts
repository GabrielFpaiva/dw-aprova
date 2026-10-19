import { ErroDaApi, mensagemDoErro } from '../api/erros'
import type { PreferenciaAndar } from '../api/tipos'
import { acaoDoErro } from '../telas/acaoDoErro'

/** As pílulas da 17 (`Yhmcp`), na ordem do `PreferenciaAndar` da API (task 93). */
export const OPCOES_DE_ANDAR: { valor: PreferenciaAndar; rotulo: string }[] = [
	{ valor: 'TERREO', rotulo: 'Térreo' },
	{ valor: 'INTERMEDIARIO', rotulo: 'Andar intermediário' },
	{ valor: 'ULTIMO', rotulo: 'Último andar' },
]

/**
 * O texto embaixo do título "Interesse enviado". Sem promessa de WhatsApp: o cliente que nasce no app só tem e-mail
 * (achado do revisor na #273, "promessa de canal que o dado não sustenta").
 */
export const INTERESSE_ENVIADO = 'A equipe da DW vai entrar em contato com você.'

export type ResultadoDoInteresse =
	| { tipo: 'enviado'; mensagem: string }
	/** Fica no diálogo, com a mensagem, e o "Enviar" tenta de novo. */
	| { tipo: 'erro'; mensagem: string }
	/** Repetir daria o mesmo erro (o imóvel saiu do ar, a sessão acabou): a tela de erro da rota resolve. */
	| { tipo: 'sair'; erro: unknown }

/**
 * O `POST /interesses` e o que a 17 faz com a resposta. O interesse já registrado conta como enviado: a pessoa quer
 * saber que a DW vai procurá-la, e vai (a mensagem do mapa explica).
 */
export async function enviarInteresse(registrar: () => Promise<unknown>): Promise<ResultadoDoInteresse> {
	try {
		await registrar()
		return { tipo: 'enviado', mensagem: INTERESSE_ENVIADO }
	} catch (erro) {
		const mensagem = mensagemDoErro(erro)
		if (erro instanceof ErroDaApi && erro.codigo === 'INTERESSE_JA_REGISTRADO')
			return { tipo: 'enviado', mensagem }
		if (acaoDoErro(erro).tipo !== 'tentar') return { tipo: 'sair', erro }
		return { tipo: 'erro', mensagem }
	}
}
