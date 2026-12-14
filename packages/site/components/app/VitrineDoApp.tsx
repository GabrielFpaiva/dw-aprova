import { Escalona } from '@/components/motion/Escalona'
import { APP } from '@/lib/app'
import { Celular } from './Celular'

/**
 * O que o app faz pela pessoa: três coisas, cada uma com a tela do app que faz aquilo. No celular, a tela fica ao lado
 * do texto, uma linha embaixo da outra (sem faixa de rolar para o lado); no computador, as três lado a lado. Os
 * celulares entram juntos, em cascata, uma vez só.
 */
export function VitrineDoApp({ tituloComo: Titulo = 'h3' }: { tituloComo?: 'h2' | 'h3' }) {
	return (
		<Escalona como="ul" className="vitrine-app">
			{APP.itens.map(item => (
				<li key={item.titulo}>
					<Celular tela={item.tela} sizes="(max-width: 819px) 140px, 260px" />
					<div className="vitrine-app-texto">
						<Titulo>{item.titulo}</Titulo>
						<p>{item.texto}</p>
					</div>
				</li>
			))}
		</Escalona>
	)
}
