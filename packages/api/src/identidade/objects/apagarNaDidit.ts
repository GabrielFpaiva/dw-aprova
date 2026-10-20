import type { ProvaDeVidaProvider } from '@shared/provaDeVida'

/**
 * O que sai da Didit depois do resultado: a sessão (documento, rosto e vídeo) e o User do `vendor_data`, que a
 * exclusão da sessão não leva e que guarda o nome e a data de nascimento lidos do documento (revisor da #300). Os dois
 * são seguros de repetir (a sessão já apagada responde 404, o User que não existe é pulado): a sessão só conta como
 * apagada depois dos dois, e o que falhar a rotina diária repete inteiro.
 */
export async function apagarNaDidit(
	provaDeVida: ProvaDeVidaProvider,
	sessao: { sessaoDidit: string; clienteId: string },
): Promise<void> {
	await provaDeVida.apagarSessao(sessao.sessaoDidit)
	await provaDeVida.apagarUsuario(sessao.clienteId)
}
