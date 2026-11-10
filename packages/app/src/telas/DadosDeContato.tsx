import { formatarWhatsapp } from '../lib/whatsapp'
import { Botao } from '../ui/Botao'
import { Campo } from '../ui/Campo'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'

const AvisoDoCampoTravado = () => <p className="-mt-2 text-ink-mute text-nota">Para mudar, fale com a DW.</p>

/**
 * 05K · Seus dados de contato (`aQA7X`, task 119): o nome e o WhatsApp, logo depois do código; sem senha (decisão 6),
 * e o e-mail veio na 04.1. Quem não quer dar os dados sai pelo "Sair".
 */
export function DadosDeContato({
	nome,
	whatsapp,
	aoMudarNome,
	aoMudarWhatsapp,
	nomeTravado = false,
	whatsappTravado = false,
	podeContinuar,
	aoContinuar,
	ocupado = false,
	erro,
	aoSair,
	saindo = false,
}: {
	nome: string
	whatsapp: string
	aoMudarNome: (nome: string) => void
	aoMudarWhatsapp: (whatsapp: string) => void
	/** O que o cadastro já tem não se edita aqui (a API só preenche o que falta): `readOnly`, com o aviso. */
	nomeTravado?: boolean
	whatsappTravado?: boolean
	podeContinuar: boolean
	aoContinuar: () => void
	ocupado?: boolean
	erro?: string
	aoSair: () => void
	saindo?: boolean
}) {
	return (
		<Tela
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					{/* uma ação por vez: a outra fica aria-disabled (a rota também a ignora), nunca `disabled` */}
					<Botao
						variante={podeContinuar ? 'primario' : 'bloqueado'}
						ocupado={ocupado}
						onClick={aoContinuar}
						{...(saindo ? { 'aria-disabled': true } : {})}
					>
						Continuar
					</Botao>
					<Botao
						variante="secundario"
						ocupado={saindo}
						onClick={aoSair}
						{...(ocupado ? { 'aria-disabled': true } : {})}
					>
						Sair
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4.5 px-6 pt-10">
				<img
					src="/mascote/corretor-celular.png"
					alt=""
					width={342}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<Titulo>Seus dados de contato</Titulo>
				<Apoio>Confira o seu nome e o seu WhatsApp. O e-mail você já confirmou.</Apoio>
				<div className="flex flex-col gap-4">
					<Campo
						rotulo="Seu nome"
						autoComplete="name"
						maxLength={120}
						readOnly={ocupado || nomeTravado}
						value={nome}
						onChange={e => aoMudarNome(e.target.value)}
					/>
					{nomeTravado && <AvisoDoCampoTravado />}
					<Campo
						rotulo="Seu WhatsApp"
						inputMode="tel"
						autoComplete="tel"
						readOnly={ocupado || whatsappTravado}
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
					{whatsappTravado && <AvisoDoCampoTravado />}
				</div>
			</div>
		</Tela>
	)
}
