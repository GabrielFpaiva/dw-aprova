import { Envelope } from '@phosphor-icons/react'
import { Botao } from '../ui/Botao'
import { Dica } from '../ui/Dica'

/**
 * 05G · Pré-aprovação em análise (`oSDlw`): a reação local ao "Mandar para a análise" (CLAUDE.md, "Estados de
 * passagem"). A barra não mede nada: é a do pen, parada, como a da 05.
 */
export function PreAprovacaoEmAnalise({ aoVerImoveis }: { aoVerImoveis: () => void }) {
	return (
		<main className="topo-seguro pe-seguro flex min-h-full flex-col bg-bg-warm">
			<div className="flex flex-1 flex-col justify-center gap-5 px-8">
				<img
					src="/mascote/corretor-notebook.png"
					alt=""
					width={326}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<h1 className="font-bold text-ink text-titulo-menor">
					Estamos analisando seus documentos com segurança
				</h1>
				<p className="text-apoio text-ink-soft">
					Pode levar até um dia útil. Você pode fechar o aplicativo — a gente avisa por e-mail assim que tiver
					novidade.
				</p>
				<div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-surface-warm">
					<div className="h-2 w-42.5 rounded-full bg-progresso" />
				</div>
				<Dica icone={Envelope}>Você recebe um e-mail quando tiver resposta</Dica>
			</div>
			<div className="flex flex-col items-center px-6 pb-7">
				<Botao variante="secundario" onClick={aoVerImoveis}>
					Ver os imóveis
				</Botao>
			</div>
		</main>
	)
}
