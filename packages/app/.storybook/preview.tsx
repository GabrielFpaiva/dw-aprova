import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/500.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import '@fontsource/nunito-sans/800.css'
import '../src/estilos.css'
import { IconContext } from '@phosphor-icons/react'
import type { Preview } from '@storybook/react-vite'
import { BarraDeStatusDeMentira } from '../src/ui/BarraDeStatusDeMentira'

/**
 * Toda story de tela é o quadro do pen: 390 × 844, com a barra de status no topo. `quadro: false` desliga, e
 * `fundoDaBarraDeStatus` pinta a barra quando o pen a pinta (o `ph-warm` do 16, sobre a foto).
 */
const preview: Preview = {
	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story, { parameters }) =>
			parameters.quadro === false ? (
				<IconContext.Provider value={{ weight: 'fill' }}>
					<Story />
				</IconContext.Provider>
			) : (
				<div className="flex h-211 w-97.5 flex-col overflow-hidden bg-bg-warm">
					<div className={`shrink-0 ${(parameters.fundoDaBarraDeStatus as string | undefined) ?? ''}`}>
						<BarraDeStatusDeMentira />
					</div>
					<div className="min-h-0 flex-1">
						<IconContext.Provider value={{ weight: 'fill' }}>
							<Story />
						</IconContext.Provider>
					</div>
				</div>
			),
	],
}

export default preview
