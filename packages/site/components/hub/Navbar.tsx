import { Bell, Building2, ChevronDown, type LucideIcon, Search } from 'lucide-react'
import { Botao } from './Botao'

/** As áreas do menu do Hub, na ordem do C · Navbar (b001Qn). */
export type AreaHub = 'visao-geral' | 'leads' | 'clientes' | 'negociacoes' | 'financiamentos' | 'imoveis'

const MENU: { area: AreaHub; rotulo: string; href: string }[] = [
	{ area: 'visao-geral', rotulo: 'Visão geral', href: '/dwhub' },
	{ area: 'leads', rotulo: 'Leads', href: '/dwhub/leads' },
	{ area: 'clientes', rotulo: 'Clientes', href: '/dwhub/clientes' },
	{ area: 'negociacoes', rotulo: 'Negociações', href: '/dwhub/negociacoes' },
	{ area: 'financiamentos', rotulo: 'Financiamentos', href: '/dwhub/financiamentos' },
	{ area: 'imoveis', rotulo: 'Imóveis', href: '/dwhub/imoveis' },
]

export interface NavbarProps {
	/** Área em destaque no menu. Telas fora do menu (Equipe, Auditoria) não destacam nenhuma. */
	ativa?: AreaHub
	iniciais: string
	temNotificacao?: boolean
	/** O botão verde da direita muda por tela ("Nova ação", "Novo cliente"…). */
	acao: { rotulo: string; icone: LucideIcon; aoClicar?: () => void }
}

/** C · Navbar (b001Qn). */
export function Navbar({ ativa, iniciais, temNotificacao = false, acao }: NavbarProps) {
	return (
		<nav className="dwhub-navbar" data-slot="navbar" aria-label="Hub">
			<a className="dwhub-navbar-marca" href="/dwhub">
				<span className="dwhub-navbar-simbolo">
					<Building2 size={18} />
				</span>
				DW HUB
			</a>
			<div className="dwhub-navbar-menu">
				{MENU.map(item => (
					<a
						key={item.area}
						className="dwhub-item-menu"
						href={item.href}
						aria-current={item.area === ativa ? 'page' : undefined}
					>
						{item.rotulo}
					</a>
				))}
			</div>
			<div className="dwhub-navbar-espaco" />
			<div className="dwhub-navbar-acoes">
				<label className="dwhub-busca" data-slot="busca" style={{ width: 280 }}>
					<Search size={18} />
					<input type="search" placeholder="Buscar cliente, CPF, unidade…" aria-label="Busca global" />
				</label>
				<button
					type="button"
					className="dwhub-notificacoes"
					data-slot="notificacoes"
					aria-label="Notificações"
				>
					<Bell size={19} />
					{temNotificacao ? <span className="dwhub-notificacoes-marcador" /> : null}
				</button>
				<Botao variante="primario" icone={acao.icone} aoClicar={acao.aoClicar}>
					{acao.rotulo}
				</Botao>
				<button type="button" className="dwhub-perfil" data-slot="perfil" aria-label="Perfil">
					<span className="dwhub-avatar">{iniciais}</span>
					<ChevronDown size={16} />
				</button>
			</div>
		</nav>
	)
}
