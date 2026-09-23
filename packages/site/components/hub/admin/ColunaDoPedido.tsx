import { BellRing, Mail, MailWarning, MapPin, Phone, Save, ShieldCheck, User } from 'lucide-react'
import { Botao } from '../Botao'
import { Campo } from '../Campo'
import { Nota } from '../Nota'
import { Painel } from '../Painel'

/** A16.6 · O que o titular pediu (Rk3ss → kxuOJ): a descrição, nas palavras dele. */
export function DescricaoDoPedido(props: {
	/** "Como chegou pelo WhatsApp, nas palavras dele" */
	subtitulo: string
	descricao: string
	/** A nota abaixo: o que falta para andar ("Confirme a identidade antes de responder…"). */
	nota?: string
}) {
	return (
		<Painel titulo="O que o titular pediu" subtitulo={props.subtitulo}>
			<div className="dwhub-pedido-corpo">
				<p>{props.descricao}</p>
				{props.nota ? <Nota icone={ShieldCheck}>{props.nota}</Nota> : null}
			</div>
		</Painel>
	)
}

export interface DadosCorrigiveis {
	nome: string
	email: string
	telefone: string
	endereco: string
}

/** A16.3 · Dados do titular (rDcu0): nome, e-mail, telefone e endereço; o CPF não se corrige. */
export function CorrecaoDeDados(props: {
	valores: DadosCorrigiveis
	/** "Rodrigo Caldas, o correspondente, será avisado: …"; nulo quando não há processo ativo. */
	aviso: string | null
	salvando?: boolean
	erro?: string
	aoMudar?: (campo: keyof DadosCorrigiveis, valor: string) => void
	aoSalvar?: () => void
}) {
	const v = props.valores
	const mudar = (campo: keyof DadosCorrigiveis) => (e: { target: { value: string } }) =>
		props.aoMudar?.(campo, e.target.value)
	return (
		<Painel titulo="Dados do titular" subtitulo="Corrija só o que o titular pediu · o CPF não se corrige">
			<form className="dwhub-formulario" noValidate onSubmit={e => e.preventDefault()}>
				<div className="dwhub-formulario-linha">
					<Campo rotulo="Nome completo" icone={User} value={v.nome} onChange={mudar('nome')} />
					<Campo rotulo="E-mail" icone={Mail} value={v.email} onChange={mudar('email')} />
				</div>
				<div className="dwhub-formulario-linha">
					<Campo rotulo="Telefone" icone={Phone} value={v.telefone} onChange={mudar('telefone')} />
					<Campo
						rotulo="Endereço"
						icone={MapPin}
						ajuda="Novo no cadastro: só a correção preenche."
						value={v.endereco}
						onChange={mudar('endereco')}
					/>
				</div>
				{props.aviso ? (
					<Nota icone={BellRing}>{props.aviso}</Nota>
				) : (
					<Nota icone={ShieldCheck}>Sem processo ativo: ninguém mais precisa ser avisado.</Nota>
				)}
				{props.erro ? (
					<p className="dwhub-erro" role="alert">
						{props.erro}
					</p>
				) : null}
				<Botao variante="primario" icone={Save} desabilitado={props.salvando} aoClicar={props.aoSalvar}>
					{props.salvando ? 'Salvando…' : 'Salvar correção'}
				</Botao>
			</form>
		</Painel>
	)
}

/** A16.7 · Resposta enviada (pj2bl): o texto anexado ao pedido, e o aviso quando o e-mail falhou. */
export function RespostaEnviada(props: {
	/** "Anexada ao pedido em 23/09 · para bruna.ferraz@gmail.com" */
	subtitulo: string
	texto: string
	falhou: boolean
}) {
	return (
		<Painel titulo="Resposta enviada" subtitulo={props.subtitulo}>
			<div className="dwhub-pedido-corpo">
				<p>{props.texto}</p>
				{props.falhou ? (
					<Nota tom="warn" icone={MailWarning}>
						O e-mail não chegou: o provedor não respondeu. A resposta continua anexada — reenvie para o mesmo
						endereço.
					</Nota>
				) : null}
			</div>
		</Painel>
	)
}
