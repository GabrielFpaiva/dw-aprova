import type { AuthErrors } from '@/lib/auth'

/**
 * Traducao de `AuthErrors` (lib/auth/erros.ts) para o texto que aparece na tela, no padrao
 * do catalogo G03 (secao 6 do doc visual): erro recuperavel nunca descarta o que a pessoa
 * digitou, sempre oferece "tentar de novo".
 *
 * `LINK_RECUPERACAO_EXPIRADO` tem tratamento especial na propria page.tsx (leva de volta
 * para a etapa "pedir link"), por isso nao teria texto de campo — mas ainda assim mapeado
 * aqui, para o aviso mostrado nesse momento.
 */
export function mensagemErro(erro: AuthErrors): string {
	switch (erro) {
		case 'LINK_RECUPERACAO_EXPIRADO':
			return 'Este link de recuperação expirou ou já foi usado. Peça um novo link.'
		case 'SENHA_FRACA':
			return 'Senha fraca. Use ao menos 10 caracteres, com letra e número.'
		case 'SENHA_IGUAL_A_ATUAL':
			return 'A nova senha não pode ser igual à senha atual.'
		case 'MUITAS_TENTATIVAS':
			return 'Muitas tentativas. Aguarde alguns minutos antes de tentar de novo.'
		default:
			return 'Não foi possível concluir agora. Tente de novo.'
	}
}
