import { UserRound } from 'lucide-react'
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

/** "Sem carteira assinada", e o valor junto só quando houver (o app grava só o tipo). */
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
	const linhas = (
		dados
			? [
					['CPF', dados.cpfMascarado],
					['Telefone', dados.telefone],
					['E-mail', dados.email],
					['Renda informada', rendaDoPerfil(dados.renda)],
				]
			: []
	).filter((l): l is [string, string] => Boolean(l[1]))
	return (
		<TelaDeAba titulo="Perfil" aba="perfil" aoIr={aoIr}>
			<div className="flex flex-1 flex-col gap-3 px-6">
				<div className="flex items-center gap-3.5">
					<span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-ph-warm">
						<UserRound size={20} aria-hidden="true" className="text-ink-mute" />
					</span>
					{dados ? (
						dados.nome && <p className="font-bold text-ink text-secao">{dados.nome}</p>
					) : (
						<p aria-busy="true" className="text-apoio text-ink-mute">
							Carregando seus dados…
						</p>
					)}
				</div>
				<hr className="border-divider" />
				<h2 className="font-bold text-ink text-secao">Seus dados</h2>
				<dl className="flex flex-col divide-y divide-divider">
					{linhas.map(([rotulo, valor]) => (
						<div key={rotulo} className="flex items-center justify-between gap-2.5 py-3.25">
							<dt className="text-corpo text-ink-soft">{rotulo}</dt>
							<dd className="font-semibold text-corpo text-ink">{valor}</dd>
						</div>
					))}
				</dl>
				<div className="flex-1" />
				<div className="pb-4">
					<Botao variante="secundario" ocupado={saindo} onClick={aoSair}>
						Sair
					</Botao>
				</div>
			</div>
		</TelaDeAba>
	)
}
