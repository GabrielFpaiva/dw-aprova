/**
 * O "Sair" do Perfil (task 31, decisão 6). Cada passo sem travar o seguinte: tira o aparelho do push (enquanto o token
 * curto vale), encerra a sessão na API pelo refresh e apaga o cofre. Sem rede, ou com a API recusando (o refresh que
 * outra aba já girou dá 401), a sessão local some mesmo assim (Review Focus 3); a da API vence sozinha em 30 dias.
 *
 * O `apagar` não leva `catch`: os cofres (`cofreDoNavegador`, `cofreSeguro`) já engolem a falha do armazenamento.
 */
export async function sair(d: {
	removerAparelho: () => Promise<unknown>
	refresh: () => Promise<string | null>
	encerrarNaApi: (refresh: string) => Promise<unknown>
	apagar: () => Promise<void>
}): Promise<void> {
	await d.removerAparelho().catch(() => undefined)
	const refresh = await d.refresh().catch(() => null)
	if (refresh) await d.encerrarNaApi(refresh).catch(() => undefined)
	await d.apagar()
}
