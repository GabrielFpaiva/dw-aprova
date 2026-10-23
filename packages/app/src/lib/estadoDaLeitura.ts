/**
 * O estado de uma tela que escreve a partir de um dado em cache (review 4 da D), calculado uma vez da leitura de que a
 * escrita depende:
 *
 * - `ocupado`: a releitura está no ar. O dado na tela pode ter acabado de mudar (o envio que deu certo ainda não aparece
 *   nele), então a escrita espera, sem aviso: no ar não é falha.
 * - `semSituacao`: a releitura falhou e assentou sobre o dado velho. O aviso aparece, com o "Tentar de novo", e a escrita
 *   segue travada. Enquanto o "Tentar de novo" relê, o aviso fica (o botão dele gira e não some sob o dedo).
 * - `livre`: o resto. Sem dado, quem decide é a rota (o carregando ou o boundary).
 *
 * A releitura pausada (`isPaused`: sem rede, o TanStack não a começa, e ela não está no ar nem falhou) também é
 * `semSituacao`, por entrada própria e não dobrada em `erro`: o dado pode estar velho, e a escrita (cuja mutation também
 * pausaria) sairia junto com a rede, repetindo o arquivo. O "Tentar de novo" que a rede de volta resolve derruba o aviso.
 *
 * O erro de antes com uma releitura que ninguém pediu (a de montagem, depois de outra rota deixar a leitura em erro) é
 * `ocupado`, não o aviso: ele piscaria por um RTT quando a API já está de volta.
 */
export type EstadoDaLeitura = 'livre' | 'ocupado' | 'semSituacao'

export function estadoDaLeitura({
	temDado,
	erro,
	relendo,
	tentandoDeNovo,
	pausado,
}: {
	temDado: boolean
	erro: boolean
	relendo: boolean
	/** O "Tentar de novo" do aviso pediu esta releitura. */
	tentandoDeNovo: boolean
	/** A releitura espera a rede (`isPaused` da query). */
	pausado: boolean
}): EstadoDaLeitura {
	if (!temDado) return 'livre'
	// o aviso que pediu a releitura fica até ela assentar, com erro ou sem (a pausa não é erro, e a rede de volta relê sem ele)
	if (pausado || tentandoDeNovo) return 'semSituacao'
	if (erro && !relendo) return 'semSituacao'
	return relendo ? 'ocupado' : 'livre'
}
