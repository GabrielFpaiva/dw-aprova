import { CheckCircle } from '@phosphor-icons/react'
import { Botao } from '../ui/Botao'
import { Dica } from '../ui/Dica'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** 05H · Pré-aprovação aprovada (`Wq5C9`): a pré-aprovação saiu; o botão cria a conta (sem corpo) e vai aos imóveis. */
export function PreAprovacaoAprovada({
	aoVer,
	ocupado = false,
	erro,
}: {
	aoVer: () => void
	ocupado?: boolean
	erro?: string
}) {
	return (
		<Tela
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<Botao ocupado={ocupado} onClick={aoVer}>
						Ver apartamentos
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4.5 px-6 pt-15.5">
				<img
					src="/mascote/aperto-de-mao.png"
					alt=""
					width={342}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<Titulo>Pré-aprovação concluída!</Titulo>
				<Apoio>Seus documentos foram aprovados. Agora é só escolher o seu apartamento.</Apoio>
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
