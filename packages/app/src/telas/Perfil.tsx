import type { MeusDados } from '../api/tipos'
import { Botao } from '../ui/Botao'
import { TelaDeAba } from '../ui/TelaDeAba'

const RENDA: Record<NonNullable<MeusDados['renda']>['tipo'], string> = {
	FORMAL: 'Com carteira assinada',
	INFORMAL: 'Sem carteira assinada',
	FORMAL_E_INFORMAL: 'As duas',
}

const reais = (centavos: number) =>
	(centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** "Sem carteira assinada · R$ 2.400,00"; sem valor, só o tipo. */
export function rendaDoPerfil(renda: MeusDados['renda']): string | null {
	if (!renda) return null
	const tipo = RENDA[renda.tipo] ?? null
	const valor = renda.valorMensalCentavos !== null ? reais(renda.valorMensalCentavos) : null
	return [tipo, valor].filter(Boolean).join(' · ') || null
}

/** 22 · Perfil (`zi0KG`), mínimo (task 31, decisão 6): campo nulo some, sem nível e sem análise mensal. */
export function Perfil({
	dados,
	aoIr,
	aoSair,
	saindo,
}: {
	dados: MeusDados | undefined
	aoIr: (caminho: string) => void
	aoSair: () => void
	saindo: boolean
}) {
	const linhas: [string, string | null][] = dados
		? [
				['Nome', dados.nome],
				['CPF', dados.cpfMascarado],
				['Telefone', dados.telefone],
				['E-mail', dados.email],
				['Renda informada', rendaDoPerfil(dados.renda)],
			]
		: []
	return (
		<TelaDeAba titulo="Perfil" aba="perfil" aoIr={aoIr}>
			{!dados && (
				<p aria-busy="true" className="text-apoio text-ink-mute">
					Carregando seus dados…
				</p>
			)}
			<dl className="flex flex-col gap-3">
				{linhas.map(([rotulo, valor]) =>
					valor ? (
						<div key={rotulo} className="flex flex-col rounded-campo bg-surface p-4">
							<dt className="text-ink-mute text-mini">{rotulo}</dt>
							<dd className="text-apoio text-ink">{valor}</dd>
						</div>
					) : null,
				)}
			</dl>
			<Botao variante="secundario" ocupado={saindo} onClick={aoSair}>
				Sair
			</Botao>
		</TelaDeAba>
	)
}
