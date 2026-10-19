import { ClipboardList, type LucideIcon, Search, User } from 'lucide-react'

/**
 * `C2 · Tab Bar — só Explorar` (`i0RHZW`): o Explorar ativo, e Minha compra e Perfil desligados com "em breve", sem
 * destino nem ação (a regra do Hub: ação de tela que ainda não existe nasce desabilitada; `aria-disabled`, que o leitor
 * de tela anuncia e o Tab alcança). O pen não tem a aba Notificações
 * (Ruling da PR B). Só a 13 a mostra, então o `aria-current` é sempre do Explorar.
 */
export function BarraDeBaixo() {
	return (
		<nav
			aria-label="Menu do aplicativo"
			className="pe-da-barra-de-baixo flex w-full shrink-0 items-start rounded-t-3xl border-divider border-t bg-surface px-2 pt-3"
		>
			<span
				aria-current="page"
				className="flex flex-1 flex-col items-center gap-1.25 rounded-campo bg-green-soft px-2 py-1.75 text-green-dark"
			>
				<Search size={20} aria-hidden="true" />
				<span className="font-extrabold text-aba">Explorar</span>
			</span>
			<EmBreve icone={ClipboardList} rotulo="Minha compra" />
			<EmBreve icone={User} rotulo="Perfil" />
		</nav>
	)
}

function EmBreve({ icone: Icone, rotulo }: { icone: LucideIcon; rotulo: string }) {
	return (
		<button
			type="button"
			aria-disabled="true"
			className="flex flex-1 flex-col items-center gap-0.75 rounded-campo px-2 py-1.75 text-ink-mute"
		>
			<Icone size={20} aria-hidden="true" />
			<span className="font-medium text-aba">{rotulo}</span>
			<span className="font-semibold text-mini">em breve</span>
		</button>
	)
}
