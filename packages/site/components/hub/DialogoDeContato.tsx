'use client'

import { Mail, Phone, UserPen } from 'lucide-react'
import { useState } from 'react'
import { Campo } from './Campo'
import { Dialogo } from './Dialogo'

export interface DadosDoContato {
	email?: string
	telefone?: string
}

export interface DialogoDeContatoProps {
	/** Se o cadastro já tem e-mail: muda a explicação, nunca mostra o e-mail. */
	temEmail: boolean
	/** O nome do cliente. */
	subtitulo: string
	enviando?: boolean
	/** A recusa da API, acima do rodapé. */
	erro?: string
	aoCancelar?: () => void
	aoSalvar?: (dados: DadosDoContato) => void
}

/** Só o que foi preenchido vai: o que fica vazio não muda no cadastro. */
export function dadosDoContato(email: string, telefone: string): DadosDoContato {
	return {
		...(email.trim() ? { email: email.trim() } : {}),
		...(telefone.trim() ? { telefone: telefone.trim() } : {}),
	}
}

/**
 * O "Editar contato" do detalhe do cliente (task 29, frente 1). O app manda o código de acesso para o
 * e-mail do cadastro; o cliente que o corretor cadastrou sem e-mail não entra até alguém pôr um aqui.
 * Trocar o e-mail desconecta o app (a API revoga as sessões). Os campos nascem vazios: o e-mail do
 * cadastro não volta para a tela.
 *
 * Sem nó no pen ainda (pendente): a casca é a do `Dialogo` compartilhado.
 */
export function DialogoDeContato(props: DialogoDeContatoProps) {
	const [email, setEmail] = useState('')
	const [telefone, setTelefone] = useState('')
	const dados = dadosDoContato(email, telefone)
	const vazio = Object.keys(dados).length === 0
	return (
		<Dialogo
			topo={112}
			icone={UserPen}
			tom="navy"
			titulo="Editar contato"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.enviando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.enviando ? 'Salvando…' : 'Salvar contato',
				icone: UserPen,
				carregando: props.enviando,
				desabilitado: vazio || props.enviando,
				dica: vazio ? 'Preencha o e-mail ou o telefone' : undefined,
				aoClicar: vazio ? undefined : () => props.aoSalvar?.(dados),
			}}
		>
			<p className="dwhub-dialogo-texto">
				{props.temEmail
					? 'Trocar o e-mail desconecta o app do cliente: ele entra de novo com o código que chega no e-mail novo.'
					: 'O app manda o código de acesso para este e-mail. Sem ele, o cliente não consegue entrar.'}
			</p>
			<Campo
				rotulo="E-mail"
				icone={Mail}
				type="email"
				value={email}
				disabled={props.enviando}
				onChange={e => setEmail(e.target.value)}
			/>
			<Campo
				rotulo="Telefone"
				icone={Phone}
				type="tel"
				value={telefone}
				disabled={props.enviando}
				onChange={e => setTelefone(e.target.value)}
			/>
		</Dialogo>
	)
}
