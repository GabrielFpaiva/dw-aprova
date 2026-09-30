'use client'

import { useCallback, useState } from 'react'
import { chamarApi } from './api'
import {
	type CampoDoRegistro,
	corpoDoRegistro,
	encerraORegistro,
	mensagemDoErroDoFinanceiro,
	type PassoDoFinanceiro,
	REGISTRADO,
	type RegistroDigitado,
	registroVazio,
} from './financeiro'
import { useAcao } from './useAcao'

/** O registro aberto: de qual negociação, qual passo, e o que o subtítulo do diálogo diz. */
export interface RegistroAberto {
	negociacaoId: string
	passo: PassoDoFinanceiro
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
}

/**
 * O registro de uma etapa do financeiro (task 69), na fila e na A06: abre o diálogo do passo, valida
 * com as regras da API (`corpoDoRegistro`), manda `POST /negociacoes/:id/financeiro/<passo>` e fecha
 * só com a tela já relida (a releitura é a da escrita, como nos outros diálogos).
 *
 * - A trava é a do `useAcao`: o segundo clique no mesmo tick não registra de novo.
 * - O erro de validação fica no campo dele e só sai quando se mexe nele.
 * - Um erro que se resolve tentando de novo fica no diálogo. O terminal (a etapa já andou, a
 *   negociação foi cancelada, o registro saiu do alcance) relê a tela e fecha o diálogo; o erro fica
 *   sobre a tela (`erroForaDoDialogo`), que já não oferece o que foi recusado.
 * - Gravado, uma falha da releitura não vira "Tente de novo", que registraria a etapa seguinte.
 */
export function useRegistrarFinanceiro(recarregar: () => Promise<unknown>) {
	const acao = useAcao(mensagemDoErroDoFinanceiro)
	const [aberto, setAberto] = useState<RegistroAberto | null>(null)
	const [digitado, setDigitado] = useState<RegistroDigitado>(() => registroVazio())
	const [erroNoCampo, setErroNoCampo] = useState<{ campo: CampoDoRegistro; texto: string } | undefined>()
	const [aviso, setAviso] = useState<string | null>(null)

	const abrir = useCallback(
		(registro: RegistroAberto) => {
			acao.limparErro()
			setAviso(null)
			setErroNoCampo(undefined)
			setDigitado(registroVazio())
			setAberto(registro)
		},
		[acao.limparErro],
	)

	const fechar = useCallback(() => {
		acao.limparErro()
		setAberto(null)
	}, [acao.limparErro])

	function mudar(campo: CampoDoRegistro, valor: string) {
		acao.limparErro()
		setErroNoCampo(atual => (atual?.campo === campo ? undefined : atual))
		setDigitado(atual => ({ ...atual, [campo]: valor }))
	}

	async function salvar(): Promise<boolean> {
		if (!aberto) return false
		const pedido = corpoDoRegistro(aberto.passo, digitado)
		if ('erro' in pedido) {
			setErroNoCampo({ campo: pedido.campo, texto: pedido.erro })
			return false
		}
		const { negociacaoId, passo } = aberto
		let terminal = false
		const gravou = await acao.executar(`financeiro:${passo}`, async () => {
			try {
				await chamarApi(`/negociacoes/${negociacaoId}/financeiro/${passo}`, {
					metodo: 'POST',
					corpo: pedido.corpo,
				})
			} catch (e) {
				terminal = encerraORegistro(e)
				if (terminal) await recarregar().catch(() => undefined)
				throw e
			}
			await recarregar().catch(() => undefined)
		})
		if (gravou || terminal) setAberto(null)
		if (gravou) setAviso(REGISTRADO[passo])
		return gravou
	}

	return {
		aberto,
		digitado,
		erroNoCampo,
		salvando: acao.ocupada !== null,
		/** O erro da API enquanto o diálogo está aberto. */
		erro: aberto ? acao.erro : undefined,
		/** O erro terminal, depois de o diálogo fechar. */
		erroForaDoDialogo: aberto ? undefined : acao.erro,
		/** O aviso verde do último registro. */
		aviso,
		limparAviso: () => setAviso(null),
		abrir,
		fechar,
		mudar,
		salvar,
	}
}
