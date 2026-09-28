'use client'

import { Bell, Building2, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import Link from 'next/link'
import { useContext } from 'react'
import { pendente } from '@/lib/hub/pendencias'
import { AreasDoPapel } from './areasDoPapel'
import { Botao } from './Botao'
import { Busca } from './Busca'
import { type ItemDoMenuDePerfil, MenuDePerfil } from './MenuDePerfil'

/** As áreas do menu do Hub, na ordem do C · Navbar (b001Qn). */
export type AreaHub = 'visao-geral' | 'leads' | 'clientes' | 'financiamentos' | 'equipe' | 'imoveis'

const MENU: { area: AreaHub; rotulo: string; href: string }[] = [
	{ area: 'visao-geral', rotulo: 'Visão geral', href: '/dwhub' },
	{ area: 'leads', rotulo: 'Leads', href: '/dwhub/leads' },
	{ area: 'clientes', rotulo: 'Clientes', href: '/dwhub/clientes' },
	{ area: 'financiamentos', rotulo: 'Financiamentos', href: '/dwhub/financiamentos' },
	{ area: 'equipe', rotulo: 'Equipe', href: '/dwhub/equipe' },
	{ area: 'imoveis', rotulo: 'Imóveis', href: '/dwhub/imoveis' },
]

/** O menu do administrador, o desenho original do C · Navbar: sem Equipe, que ele abria por fora. */
const AREAS_DO_ADMIN: AreaHub[] = ['visao-geral', 'leads', 'clientes', 'financiamentos', 'imoveis']

/**
 * O Dono vê, não opera o dia a dia (spec do Hub sem admin, "Telas › Dono"): Visão geral · Clientes ·
 * Equipe · Imóveis (D01). Auditoria, configurações e pedidos do titular ficam no menu do perfil.
 */
export const AREAS_DO_DONO: AreaHub[] = ['visao-geral', 'clientes', 'equipe', 'imoveis']

/** O correspondente só vê a própria fila: Visão geral, Clientes e Financiamentos (C01–C07). */
export const AREAS_DO_CORRESPONDENTE: AreaHub[] = ['visao-geral', 'clientes', 'financiamentos']

/**
 * O corretor vê tudo menos Financiamentos — o pen desliga esse item nas treze telas dele
 * (`Lv10o: { enabled: false }`). Quem conduz o processo na Caixa é o correspondente. Negociações
 * também não: a lista era do admin (A05) e saiu com ele (fase 2E); o corretor chega à negociação
 * pelo cliente, e as telas dela (B07, B08) destacam Clientes.
 */
export const AREAS_DO_CORRETOR: AreaHub[] = ['visao-geral', 'leads', 'clientes', 'imoveis']

export interface NavbarProps {
	/** Área em destaque no menu. Telas fora do menu (Equipe, Auditoria) não destacam nenhuma. */
	ativa?: AreaHub
	/** As áreas que o papel alcança; sem elas, as do `AreasDoPapel` ou, fora dele, as do administrador. */
	areas?: AreaHub[]
	iniciais: string
	/**
	 * Um destino a mais no menu do avatar, acima do "Sair". O correspondente chega à
	 * disponibilidade (C06) por aqui; sem ele, o menu tem só o "Sair".
	 */
	perfilHref?: string
	/** O texto desse item. O padrão serve a qualquer papel; o correspondente sobrescreve. */
	perfilRotulo?: string
	/** Só para a story do menu aberto (cjkut): os itens e o menu já aberto. */
	menuDoPerfil?: { itens: readonly ItemDoMenuDePerfil[]; aberto: boolean }
	temNotificacao?: boolean
	/**
	 * O botão verde da direita muda por tela ("Nova ação", "Novo cliente"…). Sem ele, a tela não
	 * oferece ação a quem só lê — o Dono vê, não opera.
	 */
	acao?: AcaoDaNavbar
}

/** Com botão, ele age ou está desligado de propósito: nunca mudo (spec 2026-09-25, decisão 3). */
export type AcaoDaNavbar = { rotulo: string; icone: LucideIcon } & (
	| { aoClicar: () => void; desabilitado?: never; dica?: never }
	| { desabilitado: true; dica?: string; aoClicar?: never }
)

/** C · Navbar (b001Qn). */
export function Navbar({
	ativa,
	areas,
	iniciais,
	perfilHref,
	perfilRotulo,
	menuDoPerfil,
	temNotificacao = false,
	acao,
}: NavbarProps) {
	const doPapel = useContext(AreasDoPapel)
	const menu = MENU.filter(item => (areas ?? doPapel ?? AREAS_DO_ADMIN).includes(item.area))
	return (
		<nav className="dwhub-navbar" data-slot="navbar" aria-label="Hub">
			<Link className="dwhub-navbar-marca" href="/dwhub">
				<span className="dwhub-navbar-simbolo">
					<Building2 size={18} />
				</span>
				DW HUB
			</Link>
			<div className="dwhub-navbar-menu">
				{menu.map(item => (
					<Link
						key={item.area}
						className="dwhub-item-menu"
						href={item.href}
						aria-current={item.area === ativa ? 'page' : undefined}
					>
						{item.area === ativa ? (
							// O fundo do item ativo desliza de uma área para a outra ao trocar de tela.
							<motion.span
								className="dwhub-item-menu-fundo"
								layoutId="dwhub-item-menu-ativo"
								transition={{ type: 'spring', stiffness: 420, damping: 36 }}
							/>
						) : null}
						<span className="dwhub-item-menu-rotulo">{item.rotulo}</span>
					</Link>
				))}
			</div>
			<div className="dwhub-navbar-espaco" />
			<div className="dwhub-navbar-acoes">
				<Busca placeholder="Buscar cliente, CPF, unidade…" largura={280} pendencia="busca-global" />
				<button
					type="button"
					className="dwhub-notificacoes"
					data-slot="notificacoes"
					aria-label="Notificações"
					onClick={pendente('central-de-notificacoes')}
				>
					<Bell size={19} />
					{temNotificacao ? <span className="dwhub-notificacoes-marcador" /> : null}
				</button>
				{acao ? (
					<Botao
						variante="primario"
						icone={acao.icone}
						aoClicar={acao.aoClicar}
						desabilitado={acao.desabilitado}
						dica={acao.dica}
					>
						{acao.rotulo}
					</Botao>
				) : null}
				<MenuDePerfil
					iniciais={iniciais}
					perfilHref={perfilHref}
					perfilRotulo={perfilRotulo}
					itens={menuDoPerfil?.itens}
					abertoDeInicio={menuDoPerfil?.aberto}
				/>
			</div>
		</nav>
	)
}
