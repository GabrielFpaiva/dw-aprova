/**
 * A releitura que uma escrita dispara (anexo B, item 18). Toda escrita que dá certo relê as leituras
 * montadas (`chamarApi`, em `api.ts`), e as telas ainda chamam `recarregar` depois dela, para esperar
 * o dado novo antes de fechar o diálogo ou soltar o botão. O `recarregar` do SWR fura a deduplicação:
 * eram dois GETs do mesmo caminho por clique. Aqui fica a releitura da escrita em curso, e o
 * `recarregar` espera por ela em vez de ir à API de novo.
 *
 * Sem dependência nenhuma, para o `api.ts` importar sem ciclo.
 */
let emCurso: Promise<void> | null = null

/** Guarda a releitura da escrita; a promessa devolvida resolve quando ela termina, com erro ou não. */
export function acompanharReleituraDaEscrita(releitura: Promise<unknown>): Promise<void> {
	const esta: Promise<void> = releitura
		.then(
			() => undefined,
			() => undefined,
		)
		.finally(() => {
			// só a própria: a releitura de uma escrita anterior que termina não esquece a da seguinte
			if (emCurso === esta) emCurso = null
		})
	emCurso = esta
	return esta
}

/**
 * Relê, a menos que a releitura de uma escrita já esteja a caminho e cubra este caminho: aí espera
 * por ela, que traz o mesmo dado. O perfil (`/equipe/me`) a escrita não relê (`releAposEscrita`), e
 * relê sempre. Uma falha da releitura não chega a quem espera — o dado anterior fica na tela
 * (`estadoDoCache`).
 */
export function relerSemRepetir(
	reler: () => Promise<unknown>,
	{ aEscritaRele = true }: { aEscritaRele?: boolean } = {},
): Promise<void> {
	if (emCurso && aEscritaRele) return emCurso
	return reler().then(
		() => undefined,
		() => undefined,
	)
}
