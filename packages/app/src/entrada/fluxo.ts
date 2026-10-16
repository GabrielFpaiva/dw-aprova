import { useSyncExternalStore } from 'react'
import type { RespostaDaIdentificacao } from '../api/tipos'

export type EstadoDaEntrada = {
	aceite: boolean
	codigoCorretor: string | null
	cpf: string | null
	desafioId: string | null
	destino: string | null
}

const VAZIO: EstadoDaEntrada = {
	aceite: false,
	codigoCorretor: null,
	cpf: null,
	desafioId: null,
	destino: null,
}

/**
 * O caminho do CPF ao código. **Só em memória** (plano, R5): CPF é dado pessoal, e recarregar a página recomeça no
 * CPF. O `codigoCorretor` do link (`?c=`) vive aqui até a verificação, que é onde a API o usa (C1).
 */
function criarFluxo() {
	let estado = VAZIO
	const ouvintes = new Set<() => void>()
	const mudar = (parcial: Partial<EstadoDaEntrada>) => {
		estado = { ...estado, ...parcial }
		for (const f of ouvintes) f()
	}
	return {
		ler: () => estado,
		aceitar: () => mudar({ aceite: true }),
		/** Os termos mudaram (`TERMOS_DESATUALIZADOS`): a 03 pede o aceite de novo. */
		exigirNovoAceite: () => mudar({ aceite: false }),
		/** O link sem `?c=` (ou com um inválido) não apaga o código que veio antes. */
		guardarCorretor: (codigoCorretor: string | null | undefined) => {
			if (codigoCorretor) mudar({ codigoCorretor })
		},
		identificado(cpf: string, r: RespostaDaIdentificacao) {
			if (r.situacao === 'FALE_COM_A_DW') return mudar({ cpf: null, desafioId: null, destino: null })
			mudar({ cpf, desafioId: r.desafioId, destino: r.situacao === 'CODIGO_ENVIADO' ? r.destino : null })
		},
		contatoInformado: (destino: string) => mudar({ destino }),
		/** O desafio venceu: volta ao CPF, com o aceite e o corretor do link. */
		recomecarPeloCpf: () => mudar({ cpf: null, desafioId: null, destino: null }),
		/** A entrada terminou (ou a pessoa saiu): nada fica. */
		zerar: () => mudar({ ...VAZIO }),
		assinar(f: () => void) {
			ouvintes.add(f)
			return () => {
				ouvintes.delete(f)
			}
		},
	}
}

export const fluxo = criarFluxo()

export function useFluxo(): EstadoDaEntrada {
	return useSyncExternalStore(fluxo.assinar, fluxo.ler, fluxo.ler)
}
