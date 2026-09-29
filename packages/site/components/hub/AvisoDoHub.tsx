'use client'

import { createContext, type ReactNode, useCallback, useContext, useState } from 'react'
import { AvisoFlutuante } from './AvisoFlutuante'

/** Fora do layout do Hub (stories, testes), avisar não faz nada. */
const AvisarContext = createContext<(texto: string) => void>(() => {})

/**
 * O aviso verde que atravessa a troca de tela (supertask de 29/09, A8 item 5). Aprovar um documento
 * na C03, salvar a simulação na C04 e registrar a conformidade na C05 terminam voltando à C02: um
 * aviso da tela que saiu sumia com ela. Este mora no layout do Hub, acima das telas, e fica os seus 5
 * segundos na tela seguinte.
 *
 * As telas que já tinham o aviso delas (o anexo da B09, o envio da C02, a entrega da B08) seguem com
 * ele: são ações que não saem da tela.
 */
export function AvisoDoHub({ children }: { children: ReactNode }) {
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const avisar = useCallback((texto: string) => setAviso({ texto, chave: Date.now() }), [])
	const sumir = useCallback(() => setAviso(null), [])
	return (
		<AvisarContext.Provider value={avisar}>
			{children}
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={sumir} semPapel />
		</AvisarContext.Provider>
	)
}

/** Mostra o aviso verde de uma ação que deu certo, mesmo que a tela troque logo depois. */
export function useAvisar(): (texto: string) => void {
	return useContext(AvisarContext)
}
