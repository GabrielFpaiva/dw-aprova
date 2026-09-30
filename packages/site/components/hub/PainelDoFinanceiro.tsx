import { type FinanceiroLido, linhasDoFinanceiro } from '@/lib/hub/financeiro'
import { ListaDados } from './ListaDados'
import { Painel } from './Painel'

export interface PainelDoFinanceiroProps {
	financeiro: FinanceiroLido
	/**
	 * O registro da próxima etapa, para quem registra (o Gerente na A06) e só quando a API oferece
	 * (`REGISTRAR_FINANCEIRO`, a regra `financeiroAnda`). Corretor e correspondente leem.
	 */
	acao?: { rotulo: string; aoClicar: () => void }
	/** Quem lê sem registrar sabe quem registra. */
	subtitulo?: string
}

/**
 * O painel "Financeiro" (task 69): o pós-conformidade da venda, na B08 do corretor, na C02 do
 * correspondente e na A06 do Gerente. O pen não o desenha (fica para a task 36): é um `Painel` com a
 * `ListaDados`, como o do financiamento ao lado.
 */
export function PainelDoFinanceiro({ financeiro, acao, subtitulo }: PainelDoFinanceiroProps) {
	return (
		<Painel
			titulo="Financeiro"
			subtitulo={subtitulo ?? 'Depois da conformidade · registram o Gerente e o financeiro'}
			acao={acao ? { rotulo: acao.rotulo, aoClicar: acao.aoClicar } : undefined}
		>
			<ListaDados dados={linhasDoFinanceiro(financeiro)} />
		</Painel>
	)
}
