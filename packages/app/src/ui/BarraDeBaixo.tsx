import { ClipboardText, type Icon, MagnifyingGlass, User } from '@phosphor-icons/react'
import { cliqueSimples } from '../lib/clique'

export type Aba = 'explorar' | 'compra' | 'perfil'

const ABAS: { aba: Aba; rotulo: string; caminho: string; icone: Icon; peso?: 'bold' }[] = [
	{ aba: 'explorar', rotulo: 'Explorar', caminho: '/explorar', icone: MagnifyingGlass, peso: 'bold' },
	{ aba: 'compra', rotulo: 'Minha compra', caminho: '/minha-compra', icone: ClipboardText },
	{ aba: 'perfil', rotulo: 'Perfil', caminho: '/perfil', icone: User },
]

/**
 * `C2 · Tab Bar` (`zr7Nu`), as três abas ativas (task 31); a ativa é a pílula cheia em `green-dark` (task 109). São links: com Ctrl ou o botão do meio abrem noutra aba,
 * como qualquer link; o clique simples troca a rota sem empilhar (`irParaAba`). A aba da rota leva `aria-current`. O pen
 * não tem a aba Notificações (fora da 31, decisão 4).
 */
export function BarraDeBaixo({ ativa, aoIr }: { ativa: Aba; aoIr: (caminho: string) => void }) {
	return (
		<nav
			aria-label="Menu do aplicativo"
			className="barra-de-baixo pe-da-barra-de-baixo flex w-full shrink-0 items-start rounded-t-3xl border-divider border-t bg-surface px-2 pt-3"
		>
			{ABAS.map(({ aba, rotulo, caminho, icone: Icone, peso }) => {
				const atual = aba === ativa
				return (
					<a
						key={aba}
						href={caminho}
						aria-current={atual ? 'page' : undefined}
						onClick={e => {
							if (!cliqueSimples(e)) return
							e.preventDefault()
							if (!atual) aoIr(caminho)
						}}
						className={`flex flex-1 flex-col items-center gap-1.25 rounded-aba px-2 py-1.75 ${atual ? 'bg-green-dark text-surface' : 'text-ink-mute'}`}
					>
						<Icone weight={peso} size={24} aria-hidden="true" />
						<span className={`text-aba ${atual ? 'font-extrabold' : 'font-medium'}`}>{rotulo}</span>
					</a>
				)
			})}
		</nav>
	)
}
