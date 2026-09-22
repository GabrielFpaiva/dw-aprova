import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'

/**
 * O id que recorta a leitura quando quem lê é o correspondente; undefined para o
 * administrador, que vê tudo. As leituras compartilhadas (A03, A07) passam isto adiante.
 */
export function recorteDoCorrespondente(ctx: ExecutionContext): string | undefined {
	return ctx.usuario?.papel === Papel.CORRESPONDENTE ? ctx.usuario.id : undefined
}

/** O id de quem lê, nas leituras só do correspondente — o Handler já garantiu o papel. */
export function correspondenteDe(ctx: ExecutionContext): string {
	const id = ctx.usuario?.id
	if (!id) throw new Error('leitura do correspondente sem usuário: o Handler deveria ter barrado')
	return id
}
