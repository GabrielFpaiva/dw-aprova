import { Button } from '@heroui/react'
import { CircleCheck } from 'lucide-react'
import { AuthLayout } from '../components/AuthLayout'

/**
 * Pagina temporaria de prova visual. Nasceu na task 3 (HeroUI + Lucide funcionando com
 * Tailwind 4) e agora tambem serve de prova da task 4: o AuthLayout compartilhado com os
 * textos da tela 01 (Login), conforme
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md secao 4. O conteudo
 * do formulario aqui e so um placeholder (Button do HeroUI) — nenhuma das 5 telas em si
 * e implementada nesta task.
 *
 * Pode ser apagada quando as telas de verdade (tasks 6-11) existirem.
 */
export default function TesteHeroUIPage() {
	return (
		<AuthLayout
			tituloLateral="O painel de quem toca a venda do começo ao fim."
			subtituloLateral="Leads, clientes, negociações, financiamento e estoque no mesmo lugar."
		>
			<div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
				<h1>Teste HeroUI + Lucide dentro do AuthLayout</h1>
				<Button>
					<CircleCheck size={18} />
					Botao HeroUI com icone Lucide
				</Button>
			</div>
		</AuthLayout>
	)
}
