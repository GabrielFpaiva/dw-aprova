/** O que uma tecla faz com o menu do Seletor aberto. Fora do componente para o teste não precisar de DOM. */
export type AcaoDaTecla =
	| { tipo: 'fechar'; devolverFoco: boolean }
	| { tipo: 'focar'; indice: number }
	| { tipo: 'nada' }

/**
 * Esc fecha e devolve o foco ao gatilho; Tab fecha e deixa o foco seguir; as setas, Home e End andam
 * pelas opções. Enter e espaço ficam com o botão da opção, que escolhe.
 */
export function teclaNoMenu(tecla: string, indice: number, total: number): AcaoDaTecla {
	switch (tecla) {
		case 'Escape':
			return { tipo: 'fechar', devolverFoco: true }
		case 'Tab':
			return { tipo: 'fechar', devolverFoco: false }
		case 'ArrowDown':
			return { tipo: 'focar', indice: (indice + 1) % total }
		case 'ArrowUp':
			return { tipo: 'focar', indice: (indice - 1 + total) % total }
		case 'Home':
			return { tipo: 'focar', indice: 0 }
		case 'End':
			return { tipo: 'focar', indice: total - 1 }
		default:
			return { tipo: 'nada' }
	}
}

/**
 * Ao abrir, o foco vai à opção escolhida: pela id, quando o Seletor a recebe (o rótulo da opção pode levar um
 * número que o do gatilho não leva, na G02); senão, à opção que o rótulo do gatilho mostra; sem ela, à primeira.
 */
export function indiceAoAbrir(
	opcoes: readonly { id?: string; rotulo: string }[],
	rotulo: string,
	escolhido?: string,
): number {
	return Math.max(
		0,
		opcoes.findIndex(o => opcaoEscolhida(o, rotulo, escolhido)),
	)
}

/** A opção escolhida: pela id quando há `escolhido`, senão pelo rótulo do gatilho. */
export function opcaoEscolhida(
	opcao: { id?: string; rotulo: string },
	rotulo: string,
	escolhido?: string,
): boolean {
	return escolhido === undefined ? opcao.rotulo === rotulo : opcao.id === escolhido
}
