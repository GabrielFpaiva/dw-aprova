import { type ReactNode, useState } from 'react'
import { type VezDaTroca, vezDaTroca } from '@/lib/hub/movimento'

/**
 * Quantas vezes `chave` trocou desde a montagem (`vezDaTroca`): 0 na montagem, e uma a mais a cada
 * valor novo. Ajusta o estado durante a renderização, como a doc do React manda para "estado que
 * segue uma prop": sem efeito, a troca aparece já na primeira pintura, sem um quadro com a vez velha.
 */
export function useVezDaTroca<T>(chave: T): number {
	const [estado, setEstado] = useState<VezDaTroca<T>>({ chave, vez: 0 })
	const proximo = vezDaTroca(estado, chave)
	if (proximo !== estado) setEstado(proximo)
	return proximo.vez
}

/**
 * O conteúdo que entra de novo quando `chave` troca: a aba escolhida, o próximo passo novo (supertask
 * de 29/09, A8 itens 2 e 4). Na montagem não anima — a entrada da tela já é do corpo do quadro —, e a
 * releitura que traz a mesma chave também não.
 *
 * A caixa é `display: contents` (`catalogo.css`, bloco "Animações"): não entra no layout, e quem
 * anima (fade e 8 px) são os filhos dela, remontados pela `key` a cada troca.
 */
export function EntraAoTrocar({ chave, children }: { chave: string; children: ReactNode }) {
	const vez = useVezDaTroca(chave)
	return (
		<div key={vez} className="dwhub-entra-ao-trocar" data-trocou={vez > 0 || undefined}>
			{children}
		</div>
	)
}
