import { House, ShieldCheck, Wallet } from '@phosphor-icons/react'
import { Aviso } from '../ui/Aviso'
import { Botao } from '../ui/Botao'
import { ItemDaLista } from '../ui/ItemDaLista'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** A barra das telas da pré-aprovação (05A–05F). */
export const PASSO_DA_PREAPROVACAO = 'Etapa 2 de 3'

/** 05A · Pré-aprovação — introdução (`FEnhe`): o que vem a seguir, com a identidade já validada. */
export function PreAprovacaoIntro({
	aoContinuar,
	aoVoltar,
}: {
	aoContinuar: () => void
	aoVoltar: () => void
}) {
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_PREAPROVACAO}
			acoes={<Botao onClick={aoContinuar}>Começar a enviar</Botao>}
		>
			<div className="flex flex-col gap-4 px-6 pt-2">
				<img
					src="/mascote/corretor-pasta.png"
					alt=""
					width={342}
					height={160}
					className="h-40 w-full object-contain"
				/>
				<Titulo>Falta pouco para a pré-aprovação</Titulo>
				<Apoio>
					Agora vamos olhar a sua renda e onde você mora. Com isso a sua corretora já segue com a sua compra.
				</Apoio>
				<Aviso tom="sucesso" icone={ShieldCheck}>
					Seu documento com foto já foi validado. Não precisa enviar de novo.
				</Aviso>
				<div className="flex flex-col gap-4">
					<ItemDaLista
						icone={Wallet}
						titulo="Seus contracheques"
						apoio="Os dois últimos, se você tem carteira assinada."
					/>
					<ItemDaLista
						icone={House}
						titulo="Comprovante de residência"
						apoio="Uma conta dos últimos três meses, com o seu endereço."
					/>
				</div>
			</div>
		</Tela>
	)
}
