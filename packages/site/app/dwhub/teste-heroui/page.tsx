import { Button } from '@heroui/react'
import { CircleCheck } from 'lucide-react'

/**
 * Pagina temporaria so para provar que @heroui/react + lucide-react renderizam com
 * Tailwind 4 dentro de app/dwhub/. Task 3 da spec de autenticacao do Hub — ver
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md.
 *
 * Pode ser apagada quando a task 4+ comecar a montar as telas de verdade.
 */
export default function TesteHeroUIPage() {
	return (
		<main style={{ padding: '3rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
			<h1>Teste HeroUI + Lucide</h1>
			<Button>
				<CircleCheck size={18} />
				Botao HeroUI com icone Lucide
			</Button>
		</main>
	)
}
