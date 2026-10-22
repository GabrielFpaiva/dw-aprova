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
 * o mostra pelo estado da leitura (erro com dado), nunca por um estado guardado: relida a leitura, ele some sozinho.
 * O botão fica fora do `role="alert"`, para o leitor de tela anunciar só o texto.
 */
export function SemSituacao({ aoTentarDeNovo, tentando }: { aoTentarDeNovo: () => void; tentando: boolean }) {
	const aviso = useRef<HTMLDivElement>(null)
	// o aviso some com o "Tentar de novo" focado (a releitura deu certo): o foco vai ao título da tela, não ao body. A
	// limpeza do layout roda antes de o nó sair do DOM, então o botão ainda está lá e focado
	useLayoutEffect(() => {
		const caixa = aviso.current
		return () => {
			if (!caixa?.contains(document.activeElement)) return
			const titulo = caixa.closest('main')?.querySelector<HTMLElement>('h1')
			if (!titulo) return
			if (!titulo.hasAttribute('tabindex')) titulo.setAttribute('tabindex', '-1')
			titulo.focus({ preventScroll: true })
		}
	}, [])
	return (
		<div ref={aviso} className="flex w-full flex-col gap-2">
			<LinhaDeErro>{TEXTO_SEM_SITUACAO}</LinhaDeErro>
			<Botao tamanho="pequeno" variante="secundario" ocupado={tentando} onClick={aoTentarDeNovo}>
				Tentar de novo
			</Botao>
		</div>
	)
}
