import { formatarWhatsapp } from '../lib/whatsapp'
import { Botao } from '../ui/Botao'
import { Campo } from '../ui/Campo'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** 05K · Criar meu acesso (`aQA7X`): sem senha (decisão 6), só o nome e o WhatsApp; o e-mail veio na 04.1. */
export function CriarConta({
	nome,
	whatsapp,
	aoMudarNome,
	aoMudarWhatsapp,
	podeCriar,
	aoCriar,
	ocupado = false,
	erro,
}: {
	nome: string
	whatsapp: string
	aoMudarNome: (nome: string) => void
	aoMudarWhatsapp: (whatsapp: string) => void
	podeCriar: boolean
	aoCriar: () => void
	ocupado?: boolean
	erro?: string
}) {
	return (
		<Tela
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<Botao variante={podeCriar ? 'primario' : 'bloqueado'} ocupado={ocupado} onClick={aoCriar}>
						Criar meu acesso
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4.5 px-6 pt-14.5">
				<img src="/mascote/pode-continuar.png" alt="" width={342} height={220} className="h-auto w-full" />
				<Titulo>Falta pouco para criar seu acesso</Titulo>
				<Apoio>Confira o seu nome e o seu WhatsApp. O e-mail você já confirmou.</Apoio>
				<div className="flex flex-col gap-4">
					<Campo
						rotulo="Seu nome"
						autoComplete="name"
						maxLength={120}
						readOnly={ocupado}
						value={nome}
						onChange={e => aoMudarNome(e.target.value)}
					/>
					<Campo
						rotulo="Seu WhatsApp"
						inputMode="tel"
						autoComplete="tel"
						readOnly={ocupado}
						value={formatarWhatsapp(whatsapp)}
						onChange={e => {
							const texto = e.target.value
							let digitos = texto.replace(/\D/g, '')
							// o apagar que só tirou um caractere da máscara ("-", ")") apaga o dígito antes dele
							if (digitos === whatsapp && texto.length < formatarWhatsapp(whatsapp).length)
								digitos = digitos.slice(0, -1)
							aoMudarWhatsapp(digitos)
						}}
					/>
				</div>
			</div>
		</Tela>
	)
}
