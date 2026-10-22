import { useLayoutEffect, useRef } from 'react'
import { Botao } from './Botao'
import { LinhaDeErro } from './LinhaDeErro'

/**
 * O texto de quem não sabe a situação de agora: a releitura falhou e o dado na tela pode estar velho. No app não há
 * página para atualizar (o WebView do Android não recarrega), então quem relê é o botão (D-18).
 */
const TEXTO_SEM_SITUACAO = 'Não foi possível ver a situação de agora.'

/**
 * O aviso da leitura com dado em cache cuja releitura falhou: a linha de erro e o "Tentar de novo", que relê. Quem usa
 * o mostra pelo estado da leitura (`lib/estadoDaLeitura`), nunca por um estado guardado: relida a leitura, ele some
 * sozinho. Enquanto o "Tentar de novo" relê, ele fica montado, com o botão girando. O botão fica fora do
 * `role="alert"`, para o leitor de tela anunciar só o texto. Para onde vai o foco quando ele some é da rota
 * (`useFocoNoTitulo`): só ela sabe se a tela inteira trocou.
 */
export function SemSituacao({ aoTentarDeNovo, tentando }: { aoTentarDeNovo: () => void; tentando: boolean }) {
	return (
		<div className="flex w-full flex-col gap-2">
			<LinhaDeErro>{TEXTO_SEM_SITUACAO}</LinhaDeErro>
			<Botao tamanho="pequeno" variante="secundario" ocupado={tentando} onClick={aoTentarDeNovo}>
				Tentar de novo
			</Botao>
		</div>
	)
}

/**
 * O foco que caiu no body volta ao título da tela de agora (review 4 da D). Quem chama é a rota, com `tela` (o passo que
 * ela mostra; `''` enquanto não há nenhum, o carregando) e `aviso` (o `SemSituacao` na tela). Age só numa troca: a tela
 * que mudou (o "Tentar de novo" que relê e a jornada já está noutro passo; o "Continuar" da 05C; o envio da 05E) ou o
 * aviso que saiu, e só com o foco no body, que é onde ele cai quando o nó focado sai do DOM. Na montagem não mexe, nem
 * na primeira tela depois do carregando, nem com o foco noutro lugar: não rouba o foco de ninguém.
 */
export function useFocoNoTitulo(tela: string, aviso: boolean) {
	const antes = useRef({ tela, aviso })
	useLayoutEffect(() => {
		const anterior = antes.current
		antes.current = { tela, aviso }
		const trocou = (anterior.tela !== '' && anterior.tela !== tela) || (anterior.aviso && !aviso)
		if (!trocou) return
		const ativo = document.activeElement
		if (ativo && ativo !== document.body) return
		const titulo = document.querySelector<HTMLElement>('main h1')
		if (!titulo) return
		if (!titulo.hasAttribute('tabindex')) titulo.setAttribute('tabindex', '-1')
		titulo.focus({ preventScroll: true })
	}, [tela, aviso])
}
