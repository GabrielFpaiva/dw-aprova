'use client'

import { Check, QrCode } from 'lucide-react'
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { type AuthErrors, confirmarEnrollMfa, iniciarEnrollMfa } from '@/lib/auth'
import '../convite/[token]/convite.css'
import '../duas-etapas/duas-etapas.css'

const TAMANHO_CODIGO = 6

interface AtivacaoDuasEtapasProps {
	/** O texto de cada erro do Supabase: o convite fala do link do convite, quem já tem conta não. */
	mensagens: Record<AuthErrors, string>
	/** O fator foi confirmado e a sessão subiu para `aal2`. */
	aoAtivar: () => void
	/**
	 * De quem é a sessão, com a saída. Só a `/dwhub/ativar-duas-etapas` passa: a sessão `aal1` sem fator
	 * fica no navegador, e num computador compartilhado outra pessoa cairia na ativação da conta alheia.
	 * No convite (04b) a conta acabou de ser criada no próprio link, e o markup da 04b não muda.
	 */
	conta?: { email: string | null; aoSair: () => void }
}

/**
 * O passo de ativar o segundo fator (QR code + 6 dígitos), da tela 04b do convite. Saiu da página do
 * convite para servir também a quem já tem conta e não tem fator (`/dwhub/ativar-duas-etapas`, task
 * 101-F); o markup e as classes são os mesmos da 04b. O título fica com cada página.
 *
 * Ao montar, abre o enroll e busca o QR — uma vez só.
 */
export function AtivacaoDuasEtapas({ mensagens, aoAtivar, conta }: AtivacaoDuasEtapasProps) {
	const [factorId, setFactorId] = useState<string | null>(null)
	const [qrCodeSvg, setQrCodeSvg] = useState<string | null>(null)
	const [carregandoQr, setCarregandoQr] = useState(false)
	const [erroQr, setErroQr] = useState<string | null>(null)
	const [digitos, setDigitos] = useState<string[]>(Array(TAMANHO_CODIGO).fill(''))
	const [carregandoMfa, setCarregandoMfa] = useState(false)
	const [erroMfa, setErroMfa] = useState<string | null>(null)
	const refsDigitos = useRef<Array<HTMLInputElement | null>>([])
	// Guarda se o enroll já foi tentado — não `carregandoQr` nem `factorId`, que voltam a um valor "de
	// novo tentável" quando a chamada falha e reentrariam no efeito a cada falha, sem intervenção nenhuma
	// da pessoa (loop de retry infinito contra o Supabase, que limita a 10 fatores por conta — cada
	// tentativa cria um fator `unverified` novo).
	const jaTentouEnrollRef = useRef(false)
	const [saindo, setSaindo] = useState(false)

	function aoSair() {
		if (!conta || saindo) return
		setSaindo(true)
		conta.aoSair()
	}

	function tentarEnrollMfa() {
		setCarregandoQr(true)
		setErroQr(null)
		iniciarEnrollMfa()
			.then(resultado => {
				if (!resultado.sucesso) {
					setErroQr(mensagens[resultado.erro])
					return
				}
				setFactorId(resultado.factorId)
				setQrCodeSvg(resultado.qrCodeSvg)
			})
			.finally(() => setCarregandoQr(false))
	}

	// Nova tentativa só acontece se a pessoa clicar em "Tentar novamente" (abaixo), nunca sozinha.
	// biome-ignore lint/correctness/useExhaustiveDependencies: tentarEnrollMfa recriada a cada render entraria em loop com o próprio efeito se entrasse nas deps.
	useEffect(() => {
		if (jaTentouEnrollRef.current) return
		jaTentouEnrollRef.current = true
		tentarEnrollMfa()
	}, [])

	function aoMudarDigito(indice: number, valor: string) {
		const limpo = valor.replace(/\D/g, '').slice(-1)
		setDigitos(atual => atual.map((d, i) => (i === indice ? limpo : d)))
		if (limpo && indice < TAMANHO_CODIGO - 1) {
			refsDigitos.current[indice + 1]?.focus()
		}
	}

	function aoColarDigitos(indice: number, evento: ClipboardEvent<HTMLInputElement>) {
		const colado = evento.clipboardData.getData('text').replace(/\D/g, '')
		if (!colado) return
		evento.preventDefault()
		setDigitos(atual => {
			const proximo = [...atual]
			for (let i = 0; i < colado.length && indice + i < TAMANHO_CODIGO; i++) {
				proximo[indice + i] = colado[i]
			}
			return proximo
		})
		const proximoFoco = Math.min(indice + colado.length, TAMANHO_CODIGO - 1)
		refsDigitos.current[proximoFoco]?.focus()
	}

	function aoTeclarDigito(indice: number, evento: KeyboardEvent<HTMLInputElement>) {
		if (evento.key === 'Backspace' && !digitos[indice] && indice > 0) {
			refsDigitos.current[indice - 1]?.focus()
		}
	}

	async function aoConfirmarMfa(evento: FormEvent) {
		evento.preventDefault()
		setErroMfa(null)

		const codigo = digitos.join('')
		if (codigo.length !== TAMANHO_CODIGO || !factorId) {
			setErroMfa('Informe os 6 dígitos do aplicativo autenticador.')
			return
		}

		setCarregandoMfa(true)
		try {
			const resultado = await confirmarEnrollMfa(codigo, factorId)
			if (!resultado.sucesso) {
				setErroMfa(mensagens[resultado.erro])
				return
			}
			aoAtivar()
		} finally {
			setCarregandoMfa(false)
		}
	}

	return (
		<form className="dwhub-convite-form" onSubmit={aoConfirmarMfa}>
			{conta ? (
				<div className="dwhub-mfa-rodape">
					{conta.email ? <p className="dwhub-convite-ajuda">Ativando para {conta.email}</p> : null}
					{/* `type="button"`: dentro do form, o Enter numa caixa de dígito não pode virar "sair" */}
					<button type="button" className="dwhub-mfa-reenviar" disabled={saindo} onClick={aoSair}>
						{saindo ? 'Saindo…' : 'Não é você? Sair'}
					</button>
				</div>
			) : null}
			<div className="dwhub-convite-cartao">
				<div className="dwhub-convite-cartao-cabecalho">
					<span className="dwhub-convite-cartao-icone">
						<QrCode size={18} />
					</span>
					<div>
						<p className="dwhub-convite-cartao-titulo">Verificação em duas etapas</p>
						<p className="dwhub-convite-cartao-detalhe">
							Leia o código no aplicativo autenticador do seu celular e informe os 6 dígitos no próximo passo.
						</p>
					</div>
				</div>

				<div className="dwhub-convite-qr">
					{qrCodeSvg ? (
						// `data.totp.qr_code` é uma data URI (data:image/svg+xml;...) pronta para
						// `src`, não markup de SVG solto — é o próprio exemplo da doc do supabase-js
						// (GoTrueMFAApi.enroll). Injetar com dangerouslySetInnerHTML renderizava a
						// URI como texto em vez do QR code escaneável.
						// biome-ignore lint/performance/noImgElement: data URI local, sem CDN do Next para otimizar.
						<img
							src={qrCodeSvg}
							alt="QR code para configurar o aplicativo autenticador"
							width={200}
							height={200}
						/>
					) : (
						<p className="dwhub-convite-ajuda">
							{/* no primeiro quadro o enroll ainda não começou: é espera, não erro */}
							{erroQr && !carregandoQr ? 'Não foi possível carregar o QR code.' : 'Gerando o código…'}
						</p>
					)}
				</div>
			</div>

			<div className="dwhub-convite-campo">
				<label htmlFor="digito-0">Código de 6 dígitos</label>
				<div className="dwhub-convite-digitos">
					{digitos.map((digito, indice) => (
						<input
							// biome-ignore lint/suspicious/noArrayIndexKey: posicao fixa de 6 caixas, nunca reordenada
							key={indice}
							id={`digito-${indice}`}
							ref={elemento => {
								refsDigitos.current[indice] = elemento
							}}
							className="dwhub-convite-digito"
							inputMode="numeric"
							maxLength={1}
							value={digito}
							disabled={carregandoMfa}
							onChange={evento => aoMudarDigito(indice, evento.target.value)}
							onKeyDown={evento => aoTeclarDigito(indice, evento)}
							onPaste={evento => aoColarDigitos(indice, evento)}
						/>
					))}
				</div>
			</div>

			{erroQr ? (
				<div className="dwhub-convite-erro">
					<span className="dwhub-convite-erro-icone">
						<QrCode size={14} />
					</span>
					<div>
						<p className="dwhub-convite-erro-texto">{erroQr}</p>
						<button
							type="button"
							className="dwhub-convite-tentar-novamente"
							disabled={carregandoQr}
							onClick={tentarEnrollMfa}
						>
							{carregandoQr ? 'Tentando…' : 'Tentar novamente'}
						</button>
					</div>
				</div>
			) : null}

			{erroMfa ? (
				<div className="dwhub-convite-erro">
					<span className="dwhub-convite-erro-icone">
						<Check size={14} />
					</span>
					<p className="dwhub-convite-erro-texto">{erroMfa}</p>
				</div>
			) : null}

			<button type="submit" className="dwhub-convite-botao" disabled={carregandoMfa || !factorId}>
				<Check size={18} />
				{carregandoMfa ? 'Confirmando…' : 'Confirmar e ativar'}
			</button>
		</form>
	)
}
