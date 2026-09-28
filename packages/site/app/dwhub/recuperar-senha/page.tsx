'use client'

import { AlertTriangle, Lock, Mail, RefreshCw, Send, TriangleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useEffect, useState } from 'react'
import { type AuthErrors, obterClienteAuth, redefinirSenha, solicitarRecuperacaoDeSenha } from '@/lib/auth'
import { AuthLayout } from '../components/AuthLayout'
import { Botao } from './Botao'
import { Campo } from './Campo'
import { mensagemErro } from './mensagens-erro'
import './recuperar-senha.css'
import { espaco } from '@/lib/hub/escala'

/**
 * Tela 03 — Recuperar senha (task 8).
 *
 * O design (docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md, secao 4,
 * "03 · Recuperar senha") so desenha o primeiro passo, "pedir o link". Esta pagina compoe
 * tres estados na mesma rota, porque e a mesma URL que `lib/auth/recuperacao-senha.ts`
 * codifica como destino do link do e-mail (`ROTA_REDEFINIR_SENHA`):
 *
 *   1. "pedir-link"   — formulario de e-mail, exatamente como o design.
 *   2. "link-enviado" — confirmacao, sem formulario novo (nao desenhada; composta com os
 *                       mesmos tokens/Campo/Botao/Lateral).
 *   3. "nova-senha"   — campos de senha, mostrados quando a pessoa chega pelo link (sessao
 *                       de recuperacao ja aberta pelo Supabase) (nao desenhada, idem).
 *
 * A deteccao de "cheguei pelo link" usa `auth.onAuthStateChange`, no evento `PASSWORD_RECOVERY`
 * que o Supabase dispara so quando a sessao nasceu do link de recuperacao — nao
 * `auth.getSession()` generico, que devolveria a mesma coisa para uma sessao comum do Hub ja
 * aberta no navegador (maquina compartilhada, sessao anterior) e deixaria qualquer pessoa
 * logada trocar a propria senha sem confirmar a atual, so por abrir esta URL direto. O
 * primeiro evento a chegar e sempre `INITIAL_SESSION` (com ou sem sessao) quando nao e
 * recuperacao — e o sinal de que pode ir para "pedir-link". Enquanto isso, mostra um estado
 * de carregamento simples (o catalogo G03 pede "nunca trocar a tela inteira", mas aqui ainda
 * nao ha tela nenhuma renderizada — e o primeiro paint).
 *
 * `LINK_RECUPERACAO_EXPIRADO` devolvido por `redefinirSenha` joga de volta para
 * "pedir-link" com um aviso — e assim que a tela reage a sessao de recuperacao ter
 * expirado ou ja ter sido usada.
 */

type Etapa = 'verificando' | 'pedir-link' | 'link-enviado' | 'nova-senha'

const AJUDA_SENHA = 'Mínimo de 10 caracteres, com letra e número.'

export default function RecuperarSenhaPage() {
	const [etapa, setEtapa] = useState<Etapa>('verificando')
	const [avisoLinkExpirado, setAvisoLinkExpirado] = useState(false)
	const [emailEnviado, setEmailEnviado] = useState('')

	useEffect(() => {
		const supabase = obterClienteAuth()

		const {
			data: { subscription },
		} = supabase.auth.onAuthStateChange(evento => {
			if (evento === 'PASSWORD_RECOVERY') {
				setEtapa('nova-senha')
				return
			}
			if (evento === 'INITIAL_SESSION') {
				setEtapa(atual => (atual === 'nova-senha' ? atual : 'pedir-link'))
			}
		})

		return () => subscription.unsubscribe()
	}, [])

	if (etapa === 'verificando') {
		return (
			<AuthLayout
				tituloLateral="Perder a senha não pode travar a venda."
				subtituloLateral="O link chega no e-mail corporativo e expira em 30 minutos."
			>
				<p className="rs-carregando">Verificando...</p>
			</AuthLayout>
		)
	}

	if (etapa === 'nova-senha') {
		return (
			<AuthLayout
				tituloLateral="Perder a senha não pode travar a venda."
				subtituloLateral="O link chega no e-mail corporativo e expira em 30 minutos."
			>
				<DefinirNovaSenha
					onLinkExpirado={() => {
						setAvisoLinkExpirado(true)
						setEtapa('pedir-link')
					}}
				/>
			</AuthLayout>
		)
	}

	if (etapa === 'link-enviado') {
		return (
			<AuthLayout
				tituloLateral="Perder a senha não pode travar a venda."
				subtituloLateral="O link chega no e-mail corporativo e expira em 30 minutos."
			>
				<LinkEnviado email={emailEnviado} />
			</AuthLayout>
		)
	}

	return (
		<AuthLayout
			tituloLateral="Perder a senha não pode travar a venda."
			subtituloLateral="O link chega no e-mail corporativo e expira em 30 minutos."
		>
			<PedirLink
				avisoLinkExpirado={avisoLinkExpirado}
				onEnviado={email => {
					setEmailEnviado(email)
					setEtapa('link-enviado')
				}}
			/>
		</AuthLayout>
	)
}

function PedirLink({
	avisoLinkExpirado,
	onEnviado,
}: {
	avisoLinkExpirado: boolean
	onEnviado: (email: string) => void
}) {
	const router = useRouter()
	const [email, setEmail] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erro, setErro] = useState<AuthErrors | null>(null)

	async function handleSubmit(evento: FormEvent<HTMLFormElement>) {
		evento.preventDefault()
		setEnviando(true)
		setErro(null)

		const resultado = await solicitarRecuperacaoDeSenha(email)

		setEnviando(false)
		if (resultado.sucesso) {
			onEnviado(email)
			return
		}
		setErro(resultado.erro)
	}

	return (
		<>
			<div className="rs-copy">
				<h1>Recuperar senha</h1>
				<p>Informe o e-mail cadastrado. Enviamos um link válido por 30 minutos.</p>
			</div>

			{avisoLinkExpirado ? (
				<div className="rs-aviso" style={{ marginBottom: espaco(26) }}>
					<TriangleAlert size={18} />
					<span>{mensagemErro('LINK_RECUPERACAO_EXPIRADO')}</span>
				</div>
			) : null}

			{erro ? (
				<div className="rs-erro" style={{ marginBottom: espaco(26) }}>
					<AlertTriangle size={18} />
					<span>{mensagemErro(erro)}</span>
				</div>
			) : null}

			<form className="rs-form" onSubmit={handleSubmit}>
				<Campo
					id="email"
					label="E-mail"
					icone={Mail}
					type="email"
					autoComplete="email"
					placeholder="voce@dwaprova.com.br"
					required
					value={email}
					onChange={evento => setEmail(evento.target.value)}
				/>

				<Botao icone={Send} type="submit" disabled={enviando}>
					{enviando ? 'Enviando...' : 'Enviar link de recuperação'}
				</Botao>

				<button type="button" className="rs-link" onClick={() => router.push('/dwhub/login')}>
					Voltar para o login
				</button>
			</form>
		</>
	)
}

function LinkEnviado({ email }: { email: string }) {
	const router = useRouter()
	const [reenviando, setReenviando] = useState(false)
	const [reenviado, setReenviado] = useState(false)
	const [erro, setErro] = useState<AuthErrors | null>(null)

	async function handleReenviar() {
		setReenviando(true)
		setErro(null)
		setReenviado(false)

		const resultado = await solicitarRecuperacaoDeSenha(email)

		setReenviando(false)
		if (resultado.sucesso) {
			setReenviado(true)
			return
		}
		setErro(resultado.erro)
	}

	return (
		<div className="rs-sucesso">
			<div className="rs-copy">
				<h1>Verifique seu e-mail</h1>
				<p>
					Enviamos um link de recuperação para <strong>{email}</strong>. Ele expira em 30 minutos.
				</p>
			</div>

			{erro ? (
				<div className="rs-erro">
					<AlertTriangle size={18} />
					<span>{mensagemErro(erro)}</span>
				</div>
			) : null}

			{reenviado ? <p className="rs-carregando">Link reenviado.</p> : null}

			<Botao icone={RefreshCw} secundario onClick={handleReenviar} disabled={reenviando}>
				{reenviando ? 'Reenviando...' : 'Reenviar link'}
			</Botao>

			<button type="button" className="rs-link" onClick={() => router.push('/dwhub/login')}>
				Voltar para o login
			</button>
		</div>
	)
}

function DefinirNovaSenha({ onLinkExpirado }: { onLinkExpirado: () => void }) {
	const router = useRouter()
	const [novaSenha, setNovaSenha] = useState('')
	const [confirmarSenha, setConfirmarSenha] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erro, setErro] = useState<string | null>(null)

	async function handleSubmit(evento: FormEvent<HTMLFormElement>) {
		evento.preventDefault()
		setErro(null)

		if (novaSenha !== confirmarSenha) {
			setErro('As senhas não conferem.')
			return
		}

		setEnviando(true)
		const resultado = await redefinirSenha(novaSenha)
		setEnviando(false)

		if (resultado.sucesso) {
			router.push('/dwhub/login')
			return
		}

		if (resultado.erro === 'LINK_RECUPERACAO_EXPIRADO') {
			onLinkExpirado()
			return
		}

		setErro(mensagemErro(resultado.erro))
	}

	return (
		<>
			<div className="rs-copy">
				<h1>Definir nova senha</h1>
				<p>Escolha uma nova senha para entrar no DW Hub.</p>
			</div>

			{erro ? (
				<div className="rs-erro" style={{ marginBottom: espaco(26) }}>
					<AlertTriangle size={18} />
					<span>{erro}</span>
				</div>
			) : null}

			<form className="rs-form" onSubmit={handleSubmit}>
				<Campo
					id="nova-senha"
					label="Nova senha"
					icone={Lock}
					type="password"
					autoComplete="new-password"
					ajuda={AJUDA_SENHA}
					required
					minLength={10}
					value={novaSenha}
					onChange={evento => setNovaSenha(evento.target.value)}
				/>

				<Campo
					id="confirmar-senha"
					label="Confirmar senha"
					icone={Lock}
					type="password"
					autoComplete="new-password"
					required
					minLength={10}
					value={confirmarSenha}
					onChange={evento => setConfirmarSenha(evento.target.value)}
				/>

				<Botao icone={RefreshCw} type="submit" disabled={enviando}>
					{enviando ? 'Salvando...' : 'Confirmar nova senha'}
				</Botao>
			</form>
		</>
	)
}
