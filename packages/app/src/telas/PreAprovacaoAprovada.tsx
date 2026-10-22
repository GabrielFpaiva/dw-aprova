import { CheckCircle } from '@phosphor-icons/react'
import { Botao } from '../ui/Botao'
import { Dica } from '../ui/Dica'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** 05H · Pré-aprovação aprovada (`Wq5C9`): a pré-aprovação saiu, e o próximo passo é a conta (05K). */
export function PreAprovacaoAprovada({ aoCriar }: { aoCriar: () => void }) {
	return (
		<Tela acoes={<Botao onClick={aoCriar}>Criar meu acesso</Botao>}>
			<div className="flex flex-col gap-4.5 px-6 pt-15.5">
				<img
					src="/mascote/pre-aprovacao-aprovada.png"
					alt=""
					width={342}
					height={220}
					className="h-auto w-full"
				/>
				<Titulo>Pré-aprovação concluída!</Titulo>
				<Apoio>Seus documentos foram aprovados. Agora é só criar o seu acesso.</Apoio>
				<div className="h-px bg-divider" />
				<div className="flex flex-col gap-3.25">
					<Dica icone={CheckCircle}>Renda comprovada</Dica>
					<Dica icone={CheckCircle}>Endereço confirmado</Dica>
					<Dica icone={CheckCircle}>Documento com foto validado</Dica>
				</div>
			</div>
		</Tela>
	)
}
