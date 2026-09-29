import type { TargetAndTransition, Transition } from 'motion/react'

/**
 * Os movimentos do Hub num lugar só (supertask de 29/09, A8). A regra: até 250 ms, com duração fixa
 * (as molas de antes passavam disso para assentar), nada bloqueia clique, e o movimento reduzido do
 * sistema vale — o layout protegido tem `MotionConfig reducedMotion="user"`, que tira o deslize e
 * deixa só o fade, e o `catalogo.css` faz o mesmo nas animações de CSS (bloco "Animações").
 *
 * Nas stories o `MotionConfig skipAnimations` da `.storybook/preview.tsx` desliga tudo e a régua
 * mede o estado final; a story com `parameters.movimento` liga de volta.
 */

/** A duração máxima de qualquer animação do Hub, em segundos. */
export const DURACAO_MAXIMA_S = 0.25

/** Sai rápido e assenta devagar: o "ease-out" padrão do Hub. */
export const CURVA = [0.2, 0, 0, 1] as const

/** A entrada do corpo da tela ao trocar de rota: fade e 8 px de deslize, em 180 ms. */
export const ENTRADA_DO_CORPO = {
	initial: { opacity: 0, y: 8 },
	animate: { opacity: 1, y: 0 },
	transition: { duration: 0.18, ease: CURVA },
}

/** O fundo escurecido do diálogo: fade na entrada e na saída. */
export const MOVIMENTO_DO_FUNDO = {
	initial: { opacity: 0 },
	animate: { opacity: 1 },
	exit: { opacity: 0, transition: { duration: 0.14 } },
	transition: { duration: 0.16 },
}

/** O cartão do diálogo: sobe 12 px ao entrar e desce 8 px ao sair, com um leve zoom. */
export const MOVIMENTO_DO_CARTAO = {
	initial: { opacity: 0, y: 12, scale: 0.98 },
	animate: { opacity: 1, y: 0, scale: 1 },
	exit: { opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.14, ease: CURVA } },
	transition: { duration: 0.2, ease: CURVA },
}

/** O aviso flutuante de sucesso: sobe de baixo, e ao sumir desce um pouco. */
export const ENTRADA_DO_AVISO = {
	initial: { opacity: 0, y: 16, scale: 0.96 },
	animate: { opacity: 1, y: 0, scale: 1 },
	exit: { opacity: 0, y: 8, transition: { duration: 0.18 } },
	transition: { duration: 0.22, ease: CURVA },
}

/** O sublinhado da aba ativa, que desliza até a aba escolhida (`layoutId`, como o fundo da navbar). */
export const TRANSICAO_DO_SUBLINHADO = { duration: 0.22, ease: CURVA }

/** Um alvo de animação: o que anima e, na saída, a transição dela. */
type Alvo = { opacity?: number; transition?: Transition } & Record<string, unknown>

/** O fade de um alvo (e a transição dele), sem deslize nem zoom. */
type Fade = Pick<TargetAndTransition, 'opacity' | 'transition'>

function soOFade(alvo: Alvo): Fade {
	return alvo.transition ? { opacity: alvo.opacity, transition: alvo.transition } : { opacity: alvo.opacity }
}

/**
 * O movimento com o movimento reduzido do sistema: só o fade, com a mesma duração. O
 * `reducedMotion="user"` do `motion` não anima o deslize, mas pinta o primeiro quadro na posição do
 * `initial` e a saída pula para a do `exit` — um pulo de 12 px, num quadro. Sem deslize, nada pula.
 */
export function semDeslize<T extends Transition>(movimento: {
	initial: Alvo
	animate: Alvo
	exit?: Alvo
	transition: T
}): { initial: Fade; animate: Fade; exit?: Fade; transition: T } {
	return {
		initial: soOFade(movimento.initial),
		animate: soOFade(movimento.animate),
		...(movimento.exit ? { exit: soOFade(movimento.exit) } : {}),
		transition: movimento.transition,
	}
}

/** Qual valor está na tela e quantas vezes ele já trocou desde a montagem. */
export interface VezDaTroca<T> {
	chave: T
	vez: number
}

/**
 * A troca que anima (a aba, o selo, o valor do indicador, o próximo passo). A montagem é a vez 0 e
 * não anima; cada valor diferente é uma vez nova; a mesma chave (a releitura de 30 s que trouxe o
 * mesmo dado) devolve o mesmo estado, e nada reanima.
 */
export function vezDaTroca<T>(estado: VezDaTroca<T>, chave: T): VezDaTroca<T> {
	return Object.is(estado.chave, chave) ? estado : { chave, vez: estado.vez + 1 }
}
