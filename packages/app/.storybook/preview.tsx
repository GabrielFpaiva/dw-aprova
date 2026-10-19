import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/500.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import '@fontsource/nunito-sans/800.css'
import '../src/estilos.css'
import type { Preview } from '@storybook/react-vite'
import { BarraDeStatusDeMentira } from '../src/ui/BarraDeStatusDeMentira'

/** Toda story de tela é o quadro do pen: 390 × 844, com a barra de status no topo. `quadro: false` desliga. */
const preview: Preview = {
	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story, { parameters }) =>
			parameters.quadro === false ? (
				<Story />
			) : (
				<div className="flex h-211 w-97.5 flex-col overflow-hidden bg-bg-warm">
					<BarraDeStatusDeMentira />
					<div className="min-h-0 flex-1">
						<Story />
					</div>
				</div>
			),
	],
}

export default preview
