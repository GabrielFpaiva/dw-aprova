'use client'

import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import {
	ACAO_DO_PASSO,
	ETAPAS_DO_FINANCEIRO,
	etapaDoFinanceiro,
	type FinanceiroLido,
	proximoPasso,
} from '@/lib/hub/financeiro'
import { dinheiro, duracaoDesde } from '@/lib/hub/formatar'
import type { Perfil } from '@/lib/hub/perfil'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { useRegistrarFinanceiro } from '@/lib/hub/useRegistrarFinanceiro'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { DialogoDoFinanceiro } from '../../DialogoDoFinanceiro'
import { EstadoDaTela } from '../../EstadoDaTela'
import { AREAS_DO_FINANCEIRO, AREAS_DO_GERENTE } from '../../Navbar'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { type AbaDoFinanceiro, FilaDoFinanceiro } from '../FilaDoFinanceiro'

/** O que `GET /financeiros` devolve (FilaDoFinanceiroOutputSchema, na API). */
interface FilaLida {
	contagem: Record<AbaDoFinanceiro, number>
	itens: {
		negociacao: { id: string; clienteId: string; cliente: string; unidade: string; corretor: string }
		financeiro: FinanceiroLido
	}[]
}

/** O valor que a venda já tem: o pago, se houve; senão o da nota; antes dela, nada. */
function valorDaVenda(f: FinanceiroLido): string {
	if (f.pagamento) return `Pago ${dinheiro(f.pagamento.valor)}`
	if (f.nota) return `Nota ${dinheiro(f.nota.valor)}`
	return '—'
}

/**
 * A fila do financeiro ligada à API (task 69), para quem registra: o financeiro (a raiz do Hub dele,
 * com a navbar só com "Financeiro") e o Gerente (pelo menu do avatar, com a navbar dele). A aba mora na
 * URL (`?etapa=`) e vai à API. A linha oferece a próxima etapa pela leitura (`proximoPasso`): a API
 * deixa de fora a negociação cancelada, cujo financeiro não anda, e o encerrado não oferece nada.
 */
export function FilaDoFinanceiroConectada({ iniciais, papel }: { iniciais: string; papel: Perfil['papel'] }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba = lerFiltro(consulta, 'etapa', ETAPAS_DO_FINANCEIRO) ?? 'EM_ABERTO'
	const leitura = useLeitura<FilaLida>(
		caminhoComFiltros('/financeiros', { etapa: aba === 'EM_ABERTO' ? null : aba }),
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	const recarregar = useCallback(() => leitura.recarregar(), [leitura.recarregar])
	const registro = useRegistrarFinanceiro(recarregar)
	const aberto = registro.aberto
	const itens = leitura.estado === 'pronta' ? leitura.dados.itens : null
	/** O diálogo aberto some se a releitura tirou a venda da fila ou a etapa andou (outra aba, outra pessoa). */
	const aindaNaFila =
		aberto !== null &&
		(itens?.some(
			i => i.negociacao.id === aberto.negociacaoId && proximoPasso(i.financeiro.etapa) === aberto.passo,
		) ??
			false)
	const { saiuDaTela } = registro
	// e diz por quê; o próprio registro, que também tira a etapa, o hook ignora
	useEffect(() => {
		if (aberto !== null && itens !== null && !aindaNaFila) saiuDaTela()
	}, [aberto, itens, aindaNaFila, saiuDaTela])
	const doGerente = papel === 'GERENTE'
	const navbar = doGerente
		? { areas: AREAS_DO_GERENTE }
		: { areas: AREAS_DO_FINANCEIRO, ativa: 'financeiro' as const }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.FINANCEIRO}
				navbar={{ ...navbar, iniciais }}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { contagem } = leitura.dados
	const agora = new Date()
	// a lista velha à vista, com a nova a caminho, não age (revisar-pr, "lista velha com ação ligada")
	const podeAgir = !leitura.recarregando
	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<FilaDoFinanceiro
				iniciais={iniciais}
				navbar={navbar}
				contagem={contagem}
				abaAtiva={aba}
				aoTrocarAba={nova => trocar({ etapa: nova === 'EM_ABERTO' ? null : nova })}
				deFora={Math.max(0, (contagem[aba] ?? 0) - leitura.dados.itens.length)}
				vendas={leitura.dados.itens.map(({ negociacao: n, financeiro: f }) => {
					const passo = proximoPasso(f.etapa)
					return {
						id: n.id,
						cliente: n.cliente,
						// a A06 é do Gerente; o financeiro não abre negociação
						href: doGerente ? `/dwhub/negociacoes/${n.id}` : undefined,
						unidade: n.unidade,
						corretor: n.corretor,
						valor: valorDaVenda(f),
						desde: duracaoDesde(f.atualizadoEm, agora),
						etapa: etapaDoFinanceiro(f.etapa),
						acao:
							passo && podeAgir
								? {
										rotulo: ACAO_DO_PASSO[passo],
										aoClicar: () =>
											registro.abrir({
												negociacaoId: n.id,
												passo,
												subtitulo: `${n.cliente} · ${n.unidade}`,
											}),
									}
								: undefined,
					}
				})}
				sobreposicao={
					<>
						<AnimatePresence>
							{aberto && aindaNaFila ? (
								<DialogoDoFinanceiro
									key="registrar"
									passo={aberto.passo}
									subtitulo={aberto.subtitulo}
									digitado={registro.digitado}
									salvando={registro.salvando}
									erroNoCampo={registro.erroNoCampo}
									erro={registro.erro}
									aoMudar={registro.mudar}
									aoCancelar={registro.fechar}
									aoSalvar={registro.salvar}
								/>
							) : null}
						</AnimatePresence>
						<AvisoFlutuante texto={registro.aviso} aoSumir={registro.limparAviso} />
						<ErroFlutuante texto={registro.erroForaDoDialogo} />
					</>
				}
			/>
		</EsmaeceAoRecarregar>
	)
}
