import { mensagemDoErro } from '../api/erros'
import { type AcaoDoErro, acaoDoErro } from './acaoDoErro'

/** O erro de qualquer rota: a mensagem do mapa e a ação que resolve. Nunca a tela em branco. */
export function TelaDeErro({ erro, aoAgir }: { erro: unknown; aoAgir: (acao: AcaoDoErro) => void }) {
	const acao = acaoDoErro(erro)
	return (
		<main className="topo-seguro flex min-h-full flex-col gap-4 px-6 pt-16">
			<h1 className="font-bold text-2xl text-ink">Não deu certo</h1>
			<p className="text-ink-soft">{mensagemDoErro(erro)}</p>
			<button
				type="button"
				className="mt-4 h-14 rounded-2xl bg-navy font-bold text-surface"
				onClick={() => aoAgir(acao)}
			>
				{acao.rotulo}
			</button>
		</main>
	)
}
