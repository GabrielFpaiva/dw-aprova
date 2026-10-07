import type { Preview } from '@storybook/nextjs-vite'
import { MotionConfig } from 'motion/react'
import { Nunito_Sans } from 'next/font/google'
import '../app/globals.css'
import '../app/dwhub/heroui.css'
import '../app/dwhub/tokens.css'

// A mesma fonte do app/layout.tsx. Fonte diferente vira diff em toda linha de texto da régua.
const nunito = Nunito_Sans({
	subsets: ['latin'],
	weight: ['400', '600', '700', '800'],
	display: 'swap',
	variable: '--fonte',
})

const preview: Preview = {
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story, { parameters }) => (
			<div
				className={nunito.variable}
				style={{ fontFamily: 'var(--fonte), system-ui, sans-serif' }}
				// as animações de CSS do Hub (bloco "Animações" do `catalogo.css`) também param
				data-movimento={parameters.movimento ? 'sim' : 'nao'}
			>
				{/* A régua fotografa a tela parada: sem isso, o corpo do TelaHub sai no meio do fade. A story
				    com `parameters.movimento` (a variante "ComMovimento", fora da régua) liga o movimento de
				    volta, com o mesmo respeito ao movimento reduzido do layout do Hub. */}
				<MotionConfig skipAnimations={!parameters.movimento} reducedMotion="user">
					<Story />
				</MotionConfig>
			</div>
		),
	],
}

export default preview
