import { ChatCircleDots, ClipboardText, type Icon, MagnifyingGlass, User } from '@phosphor-icons/react'
import { createContext, useContext } from 'react'
import { cliqueSimples } from '../lib/clique'

export type Aba = 'explorar' | 'compra' | 'duda' | 'perfil'

const ABAS: {
	aba: Aba
	rotulo: string /** Com quatro abas, o nome inteiro não cabe numa linha. */
	curto?: string
	caminho: string
	icone: Icon
	peso?: 'bold'
}[] = [
	{ aba: 'explorar', rotulo: 'Explorar', caminho: '/explorar', icone: MagnifyingGlass, peso: 'bold' },
	{ aba: 'compra', rotulo: 'Minha compra', curto: 'Compra', caminho: '/minha-compra', icone: ClipboardText },
	{ aba: 'duda', rotulo: 'Duda', caminho: '/duda', icone: ChatCircleDots },
	{ aba: 'perfil', rotulo: 'Perfil', caminho: '/perfil', icone: User },
]

/** Se o chat está ligado na API. A raiz do app diz; fora dela (as stories medidas na régua), a barra é a do pen. */
export const ChatLigado = createContext(false)

/**
 * `C2 · Tab Bar` (`zr7Nu`), as três abas ativas (task 31), e a da Duda com o chat ligado (pedido do Gabriel, 08/12); a ativa é a pílula cheia em `green-dark` (task 109). São links: com Ctrl ou o botão do meio abrem noutra aba,
 * como qualquer link; o clique simples troca a rota sem empilhar (`irParaAba`). A aba da rota leva `aria-current`. O pen
 * não tem a aba Notificações (fora da 31, decisão 4).
 */
export function BarraDeBaixo({ ativa, aoIr }: { ativa: Aba; aoIr: (caminho: string) => void }) {
	const comDuda = useContext(ChatLigado) || ativa === 'duda'
	return (
		<nav
			aria-label="Menu do aplicativo"
			className="barra-de-baixo pe-da-barra-de-baixo flex w-full shrink-0 items-start rounded-t-3xl border-divider border-t bg-surface px-2 pt-3"
		>
			{ABAS.filter(({ aba }) => aba !== 'duda' || comDuda).map(
				({ aba, rotulo, curto, caminho, icone: Icone, peso }) => {
					const atual = aba === ativa
					return (
						<a
							key={aba}
							href={caminho}
							aria-label={rotulo}
							aria-current={atual ? 'page' : undefined}
							onClick={e => {
								if (!cliqueSimples(e)) return
								e.preventDefault()
								if (!atual) aoIr(caminho)
							}}
							className={`flex flex-1 flex-col items-center gap-1.25 rounded-aba px-2 py-1.75 ${atual ? 'bg-green-dark text-surface' : 'text-ink-mute'}`}
						>
							<Icone weight={peso} size={24} aria-hidden="true" />
							<span className={`text-aba ${atual ? 'font-extrabold' : 'font-medium'}`}>
								{(comDuda && curto) || rotulo}
							</span>
						</a>
					)
				},
			)}
		</nav>
	)
}
