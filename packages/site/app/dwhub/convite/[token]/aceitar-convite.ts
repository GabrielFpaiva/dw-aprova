/**
 * Cliente HTTP local desta tela para `POST /equipe/convites/:token/aceitar`
 * (packages/api/src/equipe/usecases/AceitarConvite.ts, exposta em
 * packages/api/src/equipe/handlers/internal.ts).
 *
 * Não existe ainda um cliente HTTP compartilhado para `packages/api` dentro de
 * packages/site — as outras 4 telas de autenticação falam só com o Supabase Auth
 * (`lib/auth/`), e esta é a única que precisa da nossa API, porque só ela sabe fechar o
 * convite. Por isso o fetch fica local a esta rota, e não em `lib/`, para não obrigar
 * outro agente a decidir "onde mora o cliente HTTP da API" no meio de um trabalho paralelo.
 *
 * `NEXT_PUBLIC_API_URL` é nova (ver packages/site/.env.example) — as duas variáveis do
 * Supabase já existiam para as outras telas.
 */

import type { DadosDoCorretorDigitados } from '@/lib/hub/conviteDeCorretor'

export type CodigoErroAceitarConvite =
	| 'CONVITE_NAO_ENCONTRADO'
	| 'CONVITE_EXPIRADO'
	| 'CONVITE_JA_UTILIZADO'
	| 'EMAIL_JA_CADASTRADO'
	| 'FALHA_NA_CONTA_DE_ACESSO'
	| 'DADOS_DO_CORRETOR_OBRIGATORIOS'
	| 'WHATSAPP_OBRIGATORIO'
	| 'ENTRADA_INVALIDA'
	| 'ERRO_INESPERADO'
	| 'ERRO_DE_REDE'

export type ResultadoAceitarConvite =
	| { sucesso: true; usuarioId: string; papel: string }
	| { sucesso: false; erro: CodigoErroAceitarConvite }

const CODIGOS_CONHECIDOS: ReadonlySet<string> = new Set([
	'CONVITE_NAO_ENCONTRADO',
	'CONVITE_EXPIRADO',
	'CONVITE_JA_UTILIZADO',
	'EMAIL_JA_CADASTRADO',
	'FALHA_NA_CONTA_DE_ACESSO',
	'DADOS_DO_CORRETOR_OBRIGATORIOS',
	'WHATSAPP_OBRIGATORIO',
	'ENTRADA_INVALIDA',
	'ERRO_INESPERADO',
])

function comoCodigoConhecido(valor: unknown): CodigoErroAceitarConvite {
	return typeof valor === 'string' && CODIGOS_CONHECIDOS.has(valor)
		? (valor as CodigoErroAceitarConvite)
		: 'ERRO_INESPERADO'
}

/**
 * Fecha o convite: cria a conta e o usuário no backend. `entrar()` (lib/auth/login.ts)
 * ainda precisa ser chamado depois, com sucesso, para abrir sessão no Supabase — este
 * usecase não faz login, só cria a conta.
 */
export async function aceitarConvite(
	token: string,
	senha: string,
	/**
	 * Sem máscara: o WhatsApp de todo papel (task 92), e o CRECI e o CPF do corretor (alterações de 06/10).
	 * `dadosDoAceite` decide o que vai.
	 */
	dadosDoCorretor?: DadosDoCorretorDigitados | { whatsapp: string },
): Promise<ResultadoAceitarConvite> {
	const urlBase = process.env.NEXT_PUBLIC_API_URL
	if (!urlBase) {
		throw new Error('NEXT_PUBLIC_API_URL precisa estar definida — ver packages/site/.env.example.')
	}

	let resposta: Response
	try {
		resposta = await fetch(`${urlBase}/equipe/convites/${encodeURIComponent(token)}/aceitar`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ token, senha, ...dadosDoCorretor }),
		})
	} catch {
		return { sucesso: false, erro: 'ERRO_DE_REDE' }
	}

	const corpo = await resposta.json().catch(() => undefined)

	if (!resposta.ok) {
		return { sucesso: false, erro: comoCodigoConhecido((corpo as { error?: string } | undefined)?.error) }
	}

	const saida = corpo as { usuarioId?: string; papel?: string } | undefined
	if (!saida?.usuarioId || !saida?.papel) {
		return { sucesso: false, erro: 'ERRO_INESPERADO' }
	}

	return { sucesso: true, usuarioId: saida.usuarioId, papel: saida.papel }
}
