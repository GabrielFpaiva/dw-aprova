import { obterClienteAuth } from './cliente'
import { type AuthErrors, traduzirErroAuth } from './erros'

export type DesafioMfa = { factorId: string; challengeId: string }

export type ResultadoEnviarCodigoMfa = ({ sucesso: true } & DesafioMfa) | { sucesso: false; erro: AuthErrors }

/**
 * Único fator TOTP verificado do usuário logado. O produto ativa um único 2FA por pessoa
 * (tela 04b, `iniciarEnrollMfa`) — não há UI para múltiplos fatores, então o primeiro
 * verificado é sempre o certo.
 */
async function fatorTotpVerificado(): Promise<{ id: string } | undefined> {
	const supabase = obterClienteAuth()
	const { data, error } = await supabase.auth.mfa.listFactors()
	if (error || !data) return undefined
	return data.totp.find(fator => fator.status === 'verified')
}

/**
 * Tela 02 — abre um challenge de MFA para o fator TOTP do usuário. Chamar de novo é o
 * "reenvio": TOTP não tem e-mail/SMS para reenviar, o código já muda sozinho a cada 30s no
 * aplicativo autenticador — reenviar aqui significa abrir um challenge novo (o anterior pode
 * ter expirado) para o próximo `confirmarCodigoMfa`.
 */
export async function enviarCodigoMfa(): Promise<ResultadoEnviarCodigoMfa> {
	const fator = await fatorTotpVerificado()
	if (!fator) return { sucesso: false, erro: 'FATOR_MFA_NAO_ENCONTRADO' }

	const supabase = obterClienteAuth()
	const { data, error } = await supabase.auth.mfa.challenge({ factorId: fator.id })
	if (error || !data) return { sucesso: false, erro: traduzirErroAuth(error) }

	return { sucesso: true, factorId: fator.id, challengeId: data.id }
}

export type ResultadoConfirmarMfa = { sucesso: true } | { sucesso: false; erro: AuthErrors }

/** Tela 02 — confirma o código de 6 dígitos contra o challenge aberto por `enviarCodigoMfa`. */
export async function confirmarCodigoMfa(
	codigo: string,
	desafio: DesafioMfa,
): Promise<ResultadoConfirmarMfa> {
	const supabase = obterClienteAuth()
	const { error } = await supabase.auth.mfa.verify({
		factorId: desafio.factorId,
		challengeId: desafio.challengeId,
		code: codigo,
	})

	if (error) return { sucesso: false, erro: traduzirErroAuth(error) }
	return { sucesso: true }
}

export type ResultadoIniciarEnrollMfa =
	| { sucesso: true; factorId: string; qrCodeSvg: string; segredo: string; uriOtpAuth: string }
	| { sucesso: false; erro: AuthErrors }

/**
 * Remove os fatores TOTP `unverified` que sobraram de enrolls abandonados (tela fechada antes
 * do código, recarregada, `iniciarEnrollMfa` chamado de novo). O Supabase limita a 10 fatores
 * por conta — sem essa limpeza, cada tentativa nova empilha um fator órfão a mais e, depois de
 * 10, todo enroll futuro passa a falhar permanentemente, mesmo para quem nunca completou o
 * 2FA. Fatores `verified` nunca entram aqui: unenroll de um `verified` derrubaria o 2FA de
 * quem já o ativou, e não é isso que "começar um novo enroll" pede.
 */
async function limparFatoresNaoVerificados(): Promise<void> {
	const supabase = obterClienteAuth()
	const { data, error } = await supabase.auth.mfa.listFactors()
	if (error || !data) return

	// `data.totp` só traz fatores `verified` (o SDK tipa os buckets por tipo assim); os
	// `unverified` só aparecem em `data.all`, junto com os de outros tipos.
	const naoVerificados = data.all.filter(
		fator => fator.factor_type === 'totp' && fator.status === 'unverified',
	)
	await Promise.all(naoVerificados.map(fator => supabase.auth.mfa.unenroll({ factorId: fator.id })))
}

/**
 * Tela 04b — inicia o enroll de um fator TOTP e devolve o QR code (SVG inline) para o
 * usuário escanear no aplicativo autenticador. O fator fica `unverified` até
 * `confirmarEnrollMfa`; se a pessoa abandonar a tela, `limparFatoresNaoVerificados` acima
 * evita que o fator órfão (e os das tentativas seguintes) se acumulem.
 */
export async function iniciarEnrollMfa(): Promise<ResultadoIniciarEnrollMfa> {
	const supabase = obterClienteAuth()

	await limparFatoresNaoVerificados()

	const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' })

	if (error || !data) return { sucesso: false, erro: traduzirErroAuth(error) }

	return {
		sucesso: true,
		factorId: data.id,
		qrCodeSvg: data.totp.qr_code,
		segredo: data.totp.secret,
		uriOtpAuth: data.totp.uri,
	}
}

/**
 * Tela 04b — confirma o código de 6 dígitos do fator recém-criado, em uma chamada só
 * (challenge + verify), e ativa o 2FA. A partir daqui a sessão sobe para `aal2`.
 */
export async function confirmarEnrollMfa(codigo: string, factorId: string): Promise<ResultadoConfirmarMfa> {
	const supabase = obterClienteAuth()
	const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo })

	if (error) return { sucesso: false, erro: traduzirErroAuth(error) }
	return { sucesso: true }
}
