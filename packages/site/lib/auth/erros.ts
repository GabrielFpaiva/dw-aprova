/**
 * Erros de autenticação traduzidos para código de domínio em português.
 *
 * Ao estilo de `ApplicationErrors`/`DomainErrors` do backend
 * (packages/api/src/equipe/errors/index.ts é a referência de nomenclatura) — mas aqui é
 * TypeScript puro do frontend: sem `BaseError`, sem depender de nada do pacote `api`. A
 * mensagem crua do Supabase (em inglês, pensada para log, não para tela) nunca deve vazar
 * para a UI; toda função deste módulo devolve um destes códigos, nunca o erro do Supabase.
 */
export type AuthErrors =
	/** E-mail ou senha não batem (tela 01). */
	| 'CREDENCIAIS_INVALIDAS'
	/** Conta existe mas o e-mail ainda não foi confirmado (tela 01). */
	| 'EMAIL_NAO_CONFIRMADO'
	/** Código de 6 dígitos não confere com o challenge aberto (telas 02 e 04b). */
	| 'CODIGO_MFA_INVALIDO'
	/** Challenge expirou antes da confirmação — pedir um novo (telas 02 e 04b). */
	| 'CODIGO_MFA_EXPIRADO'
	/** Usuário não tem fator TOTP verificado para abrir o challenge (tela 02). */
	| 'FATOR_MFA_NAO_ENCONTRADO'
	/** Conta sem 2FA configurado. Nenhuma função emite mais este código: desde a task 101-F, o
	 * login e o guard mandam a conta sem fator a `/dwhub/ativar-duas-etapas` em vez de recusar
	 * (ver `lib/auth/login.ts`). Fica porque os mapas de mensagens das telas (`Record<AuthErrors,
	 * string>`) o listam, entre eles o da tela 02 (`duas-etapas/page.tsx`). */
	| 'MFA_NAO_CONFIGURADO'
	/** Rate limit do Supabase (login, envio de e-mail ou tentativas de MFA). */
	| 'MUITAS_TENTATIVAS'
	/** Sessão de recuperação ausente ao tentar trocar a senha — link vencido, já usado, ou
	 * aberto sem passar pelo e-mail (tela 03, segunda etapa). */
	| 'LINK_RECUPERACAO_EXPIRADO'
	/** Nova senha não atende aos requisitos mínimos do Supabase (telas 03 e 04a). */
	| 'SENHA_FRACA'
	/** Nova senha igual à atual (tela 03). */
	| 'SENHA_IGUAL_A_ATUAL'
	/** Chamada que exige sessão ativa feita sem uma (fora do fluxo de recuperação — ali vira
	 * LINK_RECUPERACAO_EXPIRADO, mais específico). */
	| 'SESSAO_AUSENTE'
	/** Qualquer erro do Supabase sem tradução específica — nunca a mensagem crua, mas também
	 * nunca falso "sucesso". */
	| 'ERRO_DESCONHECIDO'

type ErroSupabaseLike = {
	message: string
	name?: string
	code?: string
	status?: number
}

function pareceErroSupabase(erro: unknown): erro is ErroSupabaseLike {
	return typeof erro === 'object' && erro !== null && 'message' in erro
}

/**
 * Traduz um erro do Supabase Auth (ou `null`, devolvido quando a chamada não deu erro) para
 * um `AuthErrors`. Os códigos usados aqui vêm de `ErrorCode` em
 * `@supabase/auth-js/dist/module/lib/error-codes.d.ts` — a lista oficial da versão instalada,
 * não uma suposição. Códigos novos que a Supabase venha a adicionar caem em
 * `ERRO_DESCONHECIDO` até este mapa ser atualizado.
 */
export function traduzirErroAuth(erro: unknown): AuthErrors {
	if (!pareceErroSupabase(erro)) return 'ERRO_DESCONHECIDO'

	if (erro.name === 'AuthSessionMissingError') return 'SESSAO_AUSENTE'
	if (erro.name === 'AuthWeakPasswordError') return 'SENHA_FRACA'

	switch (erro.code) {
		case 'invalid_credentials':
			return 'CREDENCIAIS_INVALIDAS'
		case 'email_not_confirmed':
			return 'EMAIL_NAO_CONFIRMADO'
		case 'mfa_verification_failed':
		case 'mfa_verification_rejected':
			return 'CODIGO_MFA_INVALIDO'
		case 'mfa_challenge_expired':
		case 'otp_expired':
			return 'CODIGO_MFA_EXPIRADO'
		case 'mfa_factor_not_found':
			return 'FATOR_MFA_NAO_ENCONTRADO'
		case 'over_request_rate_limit':
		case 'over_email_send_rate_limit':
		case 'over_sms_send_rate_limit':
			return 'MUITAS_TENTATIVAS'
		case 'weak_password':
			return 'SENHA_FRACA'
		case 'same_password':
			return 'SENHA_IGUAL_A_ATUAL'
		case 'session_expired':
		case 'session_not_found':
		case 'flow_state_expired':
		case 'flow_state_not_found':
			return 'LINK_RECUPERACAO_EXPIRADO'
		default:
			break
	}

	// Rede de segurança para quando o Supabase não manda `code` (SDKs antigos, ou erro de
	// rede antes de qualquer resposta HTTP): 429 é sempre rate limit.
	if (erro.status === 429) return 'MUITAS_TENTATIVAS'

	return 'ERRO_DESCONHECIDO'
}
