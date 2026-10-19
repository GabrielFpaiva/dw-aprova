import { Botao } from '../ui/Botao'
import { Campo } from '../ui/Campo'
import { Apoio, Tela, Titulo } from '../ui/Tela'

type Props = {
	valor: string
	aoMudar: (email: string) => void
	aoContinuar: () => void
	aoVoltar: () => void
	ocupado: boolean
	erro?: string
}

/** 04.1 · E-mail (`xk62A`): o CPF novo informa o e-mail que recebe o código. */
export function Email({ valor, aoMudar, aoContinuar, aoVoltar, ocupado, erro }: Props) {
	return (
		<Tela
			voltar={aoVoltar}
			acoes={
				<Botao ocupado={ocupado} onClick={aoContinuar}>
					Continuar
				</Botao>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-4">
				<Titulo>Qual é o seu e-mail?</Titulo>
				<Apoio>É para lá que vamos mandar o código de acesso.</Apoio>
				<Campo
					rotulo="E-mail"
					type="email"
					inputMode="email"
					autoComplete="email"
					placeholder="voce@exemplo.com"
					value={valor}
					onChange={e => aoMudar(e.target.value)}
					readOnly={ocupado}
					erro={erro}
				/>
			</div>
		</Tela>
	)
}
