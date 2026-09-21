import './heroui.css'
import './tokens.css'

/**
 * Hub (telas de autenticacao — docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md).
 *
 * O HeroUI v3 nao usa Provider (ver README de @heroui/react: "requires no <Provider>
 * wrapper"), entao este layout so existe para carregar o CSS do HeroUI escopado a
 * /dwhub sem tocar em app/layout.tsx nem em app/(marketing)/.
 */
export default function DwHubLayout({ children }: { children: React.ReactNode }) {
	return children
}
