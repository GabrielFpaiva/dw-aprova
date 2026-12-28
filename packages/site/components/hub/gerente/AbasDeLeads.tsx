import Link from 'next/link'

const ABAS = [
	{ id: 'esteira', rotulo: 'Esteira', href: '/dwhub/leads' },
	{ id: 'lista', rotulo: 'Lista', href: '/dwhub/leads/lista' },
	{ id: 'trafego', rotulo: 'Tráfego', href: '/dwhub/leads/trafego' },
	{ id: 'duda', rotulo: 'Duda', href: '/dwhub/leads/duda' },
] as const

/** As telas de leads da Gerente. São páginas, e não abas da mesma: por isso links, sem `role="tab"`. */
export function AbasDeLeads({ ativa }: { ativa: (typeof ABAS)[number]['id'] }) {
	return (
		<nav
			className="dwhub-abas-de-leads"
			data-slot="abas-de-leads"
			data-ativa={ativa}
			aria-label="Telas de leads"
		>
			{ABAS.map(aba => (
				<Link key={aba.id} href={aba.href} aria-current={aba.id === ativa ? 'page' : undefined}>
					{aba.rotulo}
				</Link>
			))}
		</nav>
	)
}
