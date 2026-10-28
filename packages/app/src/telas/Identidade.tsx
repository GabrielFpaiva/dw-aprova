import { Lock, ShieldCheck } from '@phosphor-icons/react'
import { Botao } from '../ui/Botao'
import { CaixaDeMarcar } from '../ui/CaixaDeMarcar'
import { ItemDaLista } from '../ui/ItemDaLista'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** O passo da identidade na barra das telas 04 (o pen: 04A, 04E e 04H). */
export const PASSO_DA_IDENTIDADE = 'Etapa 1 de 3'

export const ACEITE_DO_ROSTO =
	'Autorizo a DW e a Didit a usar a foto do meu documento e do meu rosto só para confirmar que sou eu.'

type Props = {
	aceito: boolean
	aoAceitar: (aceito: boolean) => void
	aoComecar: () => void
	aoVoltar: () => void
	ocupado?: boolean
	erro?: string
}

/**
 * 04A · Identidade — por que confirmar (`qiImT`, e `wuuc0` com o aceite marcado), com o aceite do rosto da frente 4
 * (R6, LGPD art. 11): "Começar" só anda com ele. A verificação abre numa tela da Didit.
 */
export function Identidade({ aceito, aoAceitar, aoComecar, aoVoltar, ocupado = false, erro }: Props) {
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_IDENTIDADE}
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<Botao variante={aceito ? 'primario' : 'bloqueado'} ocupado={ocupado} onClick={aoComecar}>
						Começar
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-2">
				<img
					src="/mascote/corretor-pasta.png"
					alt=""
					width={342}
					height={186}
					className="h-46.5 w-full object-contain"
				/>
				<Titulo>Agora vamos confirmar que é você</Titulo>
				<Apoio>
					A verificação abre numa tela da Didit, a empresa que confere documento e rosto para a DW.
				</Apoio>
				<div className="flex flex-col gap-4 pt-1.5">
					<ItemDaLista
						icone={ShieldCheck}
						titulo="Sua conta fica só sua"
						apoio="Ninguém usa o seu CPF no seu lugar."
					/>
					<ItemDaLista
						icone={Lock}
						titulo="Seus dados ficam protegidos"
						apoio="Suas informações só são usadas para confirmar que é você."
					/>
				</div>
				<CaixaDeMarcar marcado={aceito} aoMarcar={aoAceitar} corMarcada="green-dark" className="pt-1">
					{ACEITE_DO_ROSTO}
				</CaixaDeMarcar>
			</div>
		</Tela>
	)
}
