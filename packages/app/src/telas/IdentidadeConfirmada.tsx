import { CheckCircle } from '@phosphor-icons/react'
import { Botao } from '../ui/Botao'
import { Dica } from '../ui/Dica'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/**
 * 04G · Identidade confirmada (`w6KKiH`): a reação local da 04E à decisão (CLAUDE.md, "Estados de passagem"). Sem
 * barra: daqui só se segue.
 */
export function IdentidadeConfirmada({ aoContinuar }: { aoContinuar: () => void }) {
	return (
		<Tela acoes={<Botao onClick={aoContinuar}>Continuar para pré-aprovação</Botao>}>
			<div className="flex flex-col gap-4.5 px-6 pt-15.5">
				<img
					src="/mascote/corretor-celular.png"
					alt=""
					width={342}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<Titulo>Identidade confirmada!</Titulo>
				<Apoio>
					Tudo certo com o seu documento e com a sua foto. Agora falta só a pré-aprovação do crédito.
				</Apoio>
				<div className="h-px bg-divider" />
				<div className="flex flex-col gap-3.25">
					<Dica icone={CheckCircle}>Documento com foto validado</Dica>
					<Dica icone={CheckCircle}>Confirmação facial concluída</Dica>
				</div>
			</div>
		</Tela>
	)
}
