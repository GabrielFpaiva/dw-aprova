'use client'

import { Button, InputGroup } from '@heroui/react'
import { AlertCircle, Lock, LogIn, Mail } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useEffect, useState } from 'react'
import { type AuthErrors, entrar } from '@/lib/auth'
import { comDestino, destinoDaBusca } from '@/lib/auth/destino'
import { avisoDoLogin } from '@/lib/auth/sair'
import { AuthLayout } from '../components/AuthLayout'
import './login.css'

/**
 * Tela 01 · Login (docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md,
 * secao "01 · Login"). Textos, cores e medidas exatos vem desse doc; a lateral usa os
 * textos padrao do componente (secao "Lateral" do doc).
 *
 * Auth 100% client-side contra o Supabase via `entrar()` — ver packages/site/lib/auth.
 * O contrato de navegacao pos-login (precisaMfa -> /dwhub/duas-etapas, senao -> /dwhub) e
 * responsabilidade desta tela mesmo que as rotas de destino ainda nao existam. Com `?destino=` (o
 * layout protegido manda quem chegou sem sessao), vai a ele, e o 2FA o leva adiante (task 43).
 */

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const MENSAGENS_ERRO: Partial<Record<AuthErrors, string>> = {
	CREDENCIAIS_INVALIDAS: 'E-mail ou senha incorretos.',
	EMAIL_NAO_CONFIRMADO: 'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.',
	MUITAS_TENTATIVAS: 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.',
	MFA_NAO_CONFIGURADO:
		'Sua conta ainda não concluiu a verificação em duas etapas. Abra o link de convite que você recebeu por e-mail para terminar a configuração, ou peça ajuda ao Gerente.',
	ERRO_DESCONHECIDO: 'Não foi possível entrar agora. Tente novamente em instantes.',
}

function mensagemDeErro(erro: AuthErrors): string {
	return MENSAGENS_ERRO[erro] ?? MENSAGENS_ERRO.ERRO_DESCONHECIDO ?? 'Não foi possível entrar agora.'
}

export default function LoginPage() {
	const router = useRouter()
	const [email, setEmail] = useState('')
	const [senha, setSenha] = useState('')
	const [carregando, setCarregando] = useState(false)
	const [erro, setErro] = useState<string | null>(null)
	const [emailInvalido, setEmailInvalido] = useState(false)

	// Chegou aqui porque a API encerrou a sessão (401 no Hub): diz por quê. Lido depois da montagem
	// para o HTML do servidor, que não tem a query, bater com o primeiro render.
	// A tela de onde a pessoa veio (o link do e-mail, a sessão que caiu), lida também depois da montagem
	// e validada: só volta a uma tela do Hub (task 43).
	const [destino, setDestino] = useState('/dwhub')
	/**
	 * Os campos e o "Entrar" só ligam depois da hidratação (task 100). Antes dela, o que se digitava sumia
	 * quando o React assumia os campos controlados, e o clique fazia o envio nativo do formulário: um GET
	 * para `/dwhub/login?` que recarregava a tela e perdia o `?destino=` (a sessão que caiu voltava ao início
	 * do Hub, não à tela de onde a pessoa saiu).
	 */
	const [pronto, setPronto] = useState(false)
	useEffect(() => {
		const aviso = avisoDoLogin(window.location.search)
		if (aviso) setErro(aviso)
		setDestino(destinoDaBusca(window.location.search))
		setPronto(true)
	}, [])

	async function aoSubmeter(evento: FormEvent<HTMLFormElement>) {
		evento.preventDefault()
		setErro(null)

		if (!REGEX_EMAIL.test(email.trim())) {
			setEmailInvalido(true)
			setErro('Informe um e-mail válido.')
			return
		}
		setEmailInvalido(false)

		setCarregando(true)
		const resultado = await entrar({ email: email.trim(), senha })
		setCarregando(false)

		if (!resultado.sucesso) {
			setErro(mensagemDeErro(resultado.erro))
			return
		}

		router.push(resultado.precisaMfa ? comDestino('/dwhub/duas-etapas', destino) : destino)
	}

	return (
		<AuthLayout
			tituloLateral="O painel de quem toca a venda do começo ao fim."
			subtituloLateral="Leads, clientes, negociações, financiamento e estoque no mesmo lugar."
		>
			<div>
				<div className="dwhub-login-copy">
					<h1>Entrar no DW Hub</h1>
					<p>Use o e-mail corporativo cadastrado pelo Gerente.</p>
				</div>

				<form className="dwhub-login-form" onSubmit={aoSubmeter} noValidate>
					{erro ? (
						<div className="dwhub-login-erro" role="alert">
							<span className="dwhub-login-erro-icone">
								<AlertCircle size={18} />
							</span>
							<p>{erro}</p>
						</div>
					) : null}

					<div className="dwhub-login-campo">
						<label htmlFor="login-email">E-mail</label>
						<InputGroup className="dwhub-login-input-group" data-invalido={emailInvalido}>
							<InputGroup.Prefix className="dwhub-login-input-icone">
								<Mail size={18} />
							</InputGroup.Prefix>
							<InputGroup.Input
								id="login-email"
								type="email"
								autoComplete="email"
								placeholder="marina.souza@dwaprova.com.br"
								disabled={!pronto}
								value={email}
								onChange={evento => {
									setEmail(evento.target.value)
									if (emailInvalido) setEmailInvalido(false)
								}}
								required
							/>
						</InputGroup>
					</div>

					<div className="dwhub-login-campo">
						<label htmlFor="login-senha">Senha</label>
						<InputGroup className="dwhub-login-input-group">
							<InputGroup.Prefix className="dwhub-login-input-icone">
								<Lock size={18} />
							</InputGroup.Prefix>
							<InputGroup.Input
								id="login-senha"
								type="password"
								autoComplete="current-password"
								placeholder="••••••••••"
								disabled={!pronto}
								value={senha}
								onChange={evento => setSenha(evento.target.value)}
								required
							/>
						</InputGroup>
						<a className="dwhub-login-esqueci" href="/dwhub/recuperar-senha">
							Esqueci minha senha
						</a>
					</div>

					<Button className="dwhub-login-botao" type="submit" isDisabled={carregando || !pronto}>
						<LogIn size={18} />
						{carregando ? 'Entrando…' : 'Entrar'}
					</Button>
				</form>

				<p className="dwhub-login-rodape">Não tem acesso? Peça um convite ao Gerente da sua imobiliária.</p>
			</div>
		</AuthLayout>
	)
}
