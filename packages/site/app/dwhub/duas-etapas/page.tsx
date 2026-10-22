'use client'

import { Check, TriangleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type ClipboardEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { AuthLayout } from '../components/AuthLayout'
import './duas-etapas.css'
import { type AuthErrors, confirmarCodigoMfa, type DesafioMfa, enviarCodigoMfa } from '@/lib/auth'
import { destinoDaBusca } from '@/lib/auth/destino'
import { rumoDoHub, telaDoRumo } from '@/lib/auth/login'

/**
 * Tela 02 — Verificação em duas etapas (MFA/TOTP).
 * Textos exatos, cores e medidas: docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md,
 * seção "02 · Verificação em duas etapas" (textos) e seção 3 (layout dos 6 dígitos).
 *
 * Fluxo: ao montar, abre um challenge com `enviarCodigoMfa()` — para TOTP isso não envia
 * nada por e-mail/SMS, só cria o desafio contra o qual `confirmarCodigoMfa` verifica o
 * código de 6 dígitos que já muda sozinho no aplicativo autenticador. "Reenviar" é a mesma
 * chamada de novo (abre um challenge novo, o anterior pode ter expirado).
 */

const QUANTIDADE_DIGITOS = 6
const SEGUNDOS_REENVIO = 30

const MENSAGENS_ERRO: Record<AuthErrors, string> = {
	CODIGO_MFA_INVALIDO: 'Código incorreto. Confira os 6 dígitos no aplicativo autenticador e tente de novo.',
	CODIGO_MFA_EXPIRADO: 'O código expirou. Peça um novo código com "Reenviar" e tente de novo.',
	FATOR_MFA_NAO_ENCONTRADO: 'Não encontramos a verificação em duas etapas da sua conta. Fale com o Gerente.',
	MFA_NAO_CONFIGURADO: 'Não foi possível confirmar o código. Tente de novo.',
	MUITAS_TENTATIVAS: 'Muitas tentativas seguidas. Aguarde alguns instantes antes de tentar de novo.',
	CREDENCIAIS_INVALIDAS: 'Não foi possível confirmar o código. Tente de novo.',
	EMAIL_NAO_CONFIRMADO: 'Não foi possível confirmar o código. Tente de novo.',
	LINK_RECUPERACAO_EXPIRADO: 'Não foi possível confirmar o código. Tente de novo.',
	SENHA_FRACA: 'Não foi possível confirmar o código. Tente de novo.',
	SENHA_IGUAL_A_ATUAL: 'Não foi possível confirmar o código. Tente de novo.',
	SESSAO_AUSENTE: 'Sua sessão expirou. Faça login de novo.',
	ERRO_DESCONHECIDO: 'Não foi possível confirmar o código agora. Tente de novo.',
}

export default function DuasEtapasPage() {
	const router = useRouter()

	const [desafio, setDesafio] = useState<DesafioMfa | null>(null)
	const [digitos, setDigitos] = useState<string[]>(Array(QUANTIDADE_DIGITOS).fill(''))
	const [carregandoDesafio, setCarregandoDesafio] = useState(true)
	const [confirmando, setConfirmando] = useState(false)
	const [reenviando, setReenviando] = useState(false)
	const [contagemReenvio, setContagemReenvio] = useState(0)
	const [erro, setErro] = useState<AuthErrors | null>(null)
	// a tela de onde a pessoa veio, que o login passou adiante (task 43); lida depois da montagem
	const [destino, setDestino] = useState('/dwhub')
	useEffect(() => setDestino(destinoDaBusca(window.location.search)), [])

	const inputsRef = useRef<Array<HTMLInputElement | null>>([])

	async function abrirDesafio() {
		setReenviando(true)
		const resultado = await enviarCodigoMfa()
		setReenviando(false)

		if (!resultado.sucesso) {
			setErro(resultado.erro)
			return
		}

		setDesafio({ factorId: resultado.factorId, challengeId: resultado.challengeId })
		setErro(null)
		setContagemReenvio(SEGUNDOS_REENVIO)
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: dispara só uma vez, ao montar a tela.
	useEffect(() => {
		async function iniciar() {
			setCarregandoDesafio(true)
			// a conta desativada com sessão aal1 vai ao aviso antes do desafio: o código não é pedido (task 106.9)
			if ((await rumoDoHub()) === 'conta-desativada') {
				router.replace(telaDoRumo('conta-desativada', destinoDaBusca(window.location.search)))
				return
			}
			await abrirDesafio()
			setCarregandoDesafio(false)
			inputsRef.current[0]?.focus()
		}
		iniciar()
	}, [])

	useEffect(() => {
		if (contagemReenvio <= 0) return
		const id = setInterval(() => {
			setContagemReenvio(segundos => Math.max(0, segundos - 1))
		}, 1000)
		return () => clearInterval(id)
	}, [contagemReenvio])

	function definirDigito(indice: number, valor: string) {
		setDigitos(atual => {
			const proximo = [...atual]
			proximo[indice] = valor
			return proximo
		})
	}

	function aoDigitar(indice: number, valorBruto: string) {
		// Mantém só o último caractere digitado, e só se for numérico — cobre o caso de o
		// navegador reportar o valor inteiro do campo em vez de só a tecla nova.
		const digito = valorBruto.replace(/\D/g, '').slice(-1)
		definirDigito(indice, digito)

		if (digito && indice < QUANTIDADE_DIGITOS - 1) {
			inputsRef.current[indice + 1]?.focus()
		}
	}

	function aoTeclar(indice: number, evento: KeyboardEvent<HTMLInputElement>) {
		if (evento.key === 'Backspace' && !digitos[indice] && indice > 0) {
			evento.preventDefault()
			inputsRef.current[indice - 1]?.focus()
			definirDigito(indice - 1, '')
		} else if (evento.key === 'ArrowLeft' && indice > 0) {
			evento.preventDefault()
			inputsRef.current[indice - 1]?.focus()
		} else if (evento.key === 'ArrowRight' && indice < QUANTIDADE_DIGITOS - 1) {
			evento.preventDefault()
			inputsRef.current[indice + 1]?.focus()
		}
	}

	function aoColar(evento: ClipboardEvent<HTMLInputElement>) {
		const colado = evento.clipboardData.getData('text').replace(/\D/g, '').slice(0, QUANTIDADE_DIGITOS)
		if (!colado) return
		evento.preventDefault()

		const preenchido = Array(QUANTIDADE_DIGITOS).fill('')
		for (let i = 0; i < colado.length; i++) preenchido[i] = colado[i]
		setDigitos(preenchido)

		const proximoFoco = Math.min(colado.length, QUANTIDADE_DIGITOS - 1)
		inputsRef.current[proximoFoco]?.focus()
	}

	const codigo = digitos.join('')
	const codigoCompleto = codigo.length === QUANTIDADE_DIGITOS

	async function confirmar() {
		if (!desafio || !codigoCompleto || confirmando) return

		setConfirmando(true)
		const resultado = await confirmarCodigoMfa(codigo, desafio)
		setConfirmando(false)

		if (!resultado.sucesso) {
			// Nunca limpa os dígitos já digitados — só avisa o motivo (regra do catálogo G03).
			setErro(resultado.erro)
			return
		}

		router.push(destino)
	}

	return (
		<AuthLayout
			tituloLateral="Uma camada a mais antes de abrir a operação."
			subtituloLateral="O segundo fator vale para todos os perfis, sem exceção."
		>
			<div className="dwhub-mfa-form">
				<div className="dwhub-mfa-copy">
					<h1>Confirme que é você</h1>
					<p>Abra o aplicativo autenticador do seu celular e informe o código de 6 dígitos que aparece lá.</p>
				</div>

				<div className="dwhub-mfa-digitos">
					{digitos.map((digito, indice) => (
						<input
							// biome-ignore lint/suspicious/noArrayIndexKey: são 6 caixas fixas, a posição é a identidade.
							key={indice}
							ref={elemento => {
								inputsRef.current[indice] = elemento
							}}
							className="dwhub-mfa-digito"
							type="text"
							inputMode="numeric"
							autoComplete="one-time-code"
							maxLength={1}
							value={digito}
							disabled={carregandoDesafio || confirmando}
							onChange={evento => aoDigitar(indice, evento.target.value)}
							onKeyDown={evento => aoTeclar(indice, evento)}
							onPaste={aoColar}
							aria-label={`Dígito ${indice + 1} do código`}
						/>
					))}
				</div>

				<p className="dwhub-mfa-ajuda">
					O código muda a cada 30 segundos. Perdeu o acesso ao aplicativo? Fale com o Gerente.
				</p>

				{erro && (
					<div className="dwhub-mfa-erro" role="alert">
						<span className="dwhub-mfa-erro-icone">
							<TriangleAlert size={16} />
						</span>
						<p className="dwhub-mfa-erro-texto">{MENSAGENS_ERRO[erro]}</p>
					</div>
				)}

				<button
					type="button"
					className="dwhub-mfa-botao"
					disabled={!desafio || !codigoCompleto || confirmando || carregandoDesafio}
					onClick={confirmar}
				>
					<Check size={18} aria-hidden />
					{confirmando ? 'Confirmando…' : 'Confirmar e entrar'}
				</button>

				<div className="dwhub-mfa-rodape">
					<button
						type="button"
						className="dwhub-mfa-reenviar"
						disabled={reenviando || contagemReenvio > 0 || carregandoDesafio}
						onClick={abrirDesafio}
					>
						{reenviando
							? 'Reenviando…'
							: contagemReenvio > 0
								? `Reenviar código (${contagemReenvio}s)`
								: 'Reenviar código'}
					</button>

					{/*
					 * A spec de auth (docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md,
					 * seção 4) só pede o texto do link "Usar um código de recuperação" — não existe
					 * fluxo de código de recuperação de MFA desenhado ou especificado em nenhum doc
					 * do projeto. Fica como link desabilitado até essa tela existir.
					 */}
					<button type="button" className="dwhub-mfa-recuperacao" disabled>
						Usar um código de recuperação
					</button>
				</div>
			</div>
		</AuthLayout>
	)
}
