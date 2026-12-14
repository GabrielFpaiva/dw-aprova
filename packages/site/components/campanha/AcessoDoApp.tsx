'use client'

import { BotoesDasLojas } from '@/components/app/BotoesDasLojas'
import { EVENTO_ABRIR_VIDEO } from '@/lib/videoDeLancamento'

/**
 * Fecho da seção do app na LP de anúncio: as lojas, sempre, e o vídeo quando ele existe. Até a task da LP (14/12) os
 * links do app só apareciam para quem já tinha deixado o contato no formulário da página; o Gabriel pediu os botões
 * de instalar fáceis de achar nas duas páginas (11/12), como a home já fazia desde 04/12.
 */
export function AcessoDoApp() {
	return (
		<div className="campanha-app-acesso">
			<BotoesDasLojas />
			{process.env.NEXT_PUBLIC_VIDEO_URL && (
				<button type="button" onClick={() => dispatchEvent(new Event(EVENTO_ABRIR_VIDEO))}>
					Assistir ao vídeo
				</button>
			)}
		</div>
	)
}
