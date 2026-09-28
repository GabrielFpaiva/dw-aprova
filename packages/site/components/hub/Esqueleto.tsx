/**
 * O corpo de uma tela do Hub enquanto a leitura não chega — G03, "Carregando": esqueleto em
 * `$border-soft` sobre `$bg`, com a forma genérica de uma tela (título, indicadores, lista).
 */
export function Esqueleto() {
	return (
		<div className="dwhub-esqueleto" data-slot="esqueleto" aria-hidden="true">
			<div className="dwhub-esqueleto-cabecalho">
				<span className="dwhub-osso" style={{ width: '32%', height: 30 }} />
				<span className="dwhub-osso" style={{ width: '48%', height: 18 }} />
			</div>
			<div className="dwhub-esqueleto-indicadores">
				{[0, 1, 2, 3].map(i => (
					<span key={i} className="dwhub-osso dwhub-osso-cartao" />
				))}
			</div>
			<div className="dwhub-esqueleto-painel">
				{[0, 1, 2, 3, 4].map(i => (
					<div key={i} className="dwhub-esqueleto-linha">
						<span className="dwhub-osso" style={{ width: 40, height: 40, borderRadius: 12 }} />
						<span className="dwhub-osso" style={{ flex: 1, height: 16 }} />
						<span className="dwhub-osso" style={{ width: 96, height: 26, borderRadius: 999 }} />
					</div>
				))}
			</div>
		</div>
	)
}
