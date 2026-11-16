import type { AcaoDaNavbar } from './Navbar'

/**
 * A ação da tela ("Novo lead", "Novo cliente", "Convidar usuário", "Novo empreendimento"…), o único botão flutuante do
 * Hub (task 124): no canto de baixo à direita, no celular e no desktop, acima da área segura do iPhone. No desktop
 * mostra o ícone da ação e o texto; no celular, só um ícone (o CSS escolhe): o `iconeNoCelular` da ação (o "+" de quem
 * cria) ou, sem ele, o próprio ícone, que diz o que a ação faz. O rótulo é o nome acessível nas duas.
 * A tela reserva o espaço dele embaixo (`--respiro-do-botao`, no `catalogo.css`).
 */
export function BotaoFlutuante({ acao }: { acao: AcaoDaNavbar }) {
	const Icone = acao.icone
	const IconeNoCelular = acao.iconeNoCelular ?? acao.icone
	return (
		<button
			type="button"
			className="dwhub-botao dwhub-botao-flutuante"
			data-slot="botao"
			data-variante="primario"
			aria-label={acao.rotulo}
			onClick={acao.aoClicar}
			disabled={acao.desabilitado}
			title={acao.dica}
		>
			<Icone className="dwhub-botao-flutuante-icone" size={18} aria-hidden />
			<IconeNoCelular className="dwhub-botao-flutuante-no-celular" size={24} aria-hidden />
			<span className="dwhub-botao-flutuante-texto">{acao.rotulo}</span>
		</button>
	)
}
