import type { Preview } from '@storybook/nextjs-vite'
import { MotionConfig } from 'motion/react'
import { Nunito_Sans } from 'next/font/google'
import '../app/globals.css'
import '../app/dwhub/heroui.css'
import '../app/dwhub/tokens.css'

// A mesma fonte do app/layout.tsx. Fonte diferente vira diff em toda linha de texto da régua.
const nunito = Nunito_Sans({
	subsets: ['latin'],
	weight: ['400', '600', '700'],
	display: 'swap',
	variable: '--fonte',
})

const preview: Preview = {
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		Story => (
			<div className={nunito.variable} style={{ fontFamily: 'var(--fonte), system-ui, sans-serif' }}>
				{/* A régua fotografa a tela parada: sem isso, o corpo do TelaHub sai no meio do fade */}
				<MotionConfig skipAnimations>
					<Story />
				</MotionConfig>
			</div>
		),
	],
}

export default preview
