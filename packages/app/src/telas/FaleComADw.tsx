import { Botao, BotaoLink } from '../ui/Botao'
import { Apoio, Tela, Titulo } from '../ui/Tela'

type Props = { urlDoWhatsapp: string; aoVoltar: () => void }

/** 04.3 · Fale com a DW (`J6jWy`): o CPF cadastrado sem e-mail. O WhatsApp é o geral da DW, nunca o do corretor. */
export function FaleComADw({ urlDoWhatsapp, aoVoltar }: Props) {
	return (
		<Tela
			voltar={aoVoltar}
			acoes={
				<>
					<BotaoLink href={urlDoWhatsapp} target="_blank" rel="noopener noreferrer">
						Falar no WhatsApp
					</BotaoLink>
					<Botao variante="secundario" onClick={aoVoltar}>
						Voltar
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-4">
				<Titulo>Falta um passo com a nossa equipe</Titulo>
				<Apoio>
					Seu CPF já está com a DW, mas sem e-mail cadastrado. Fale com a gente pelo WhatsApp e cadastramos
					para você.
				</Apoio>
			</div>
		</Tela>
	)
}
