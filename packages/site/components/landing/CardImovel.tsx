import { IconeCheque, IconeZap } from '@/components/hero/icones'
import { conversaSobreImovel, formatarReais, type Imovel } from '@/lib/conteudo'

/**
 * O card inteiro é o link para a conversa sobre aquele imóvel: é o que a pessoa quer fazer
 * depois de ver a foto e a parcela, e um alvo grande é o que o dedo acerta com a faixa andando.
 *
 * A resposta ao toque vem no `:active` (a pressão), não no fim do toque — ver o CSS de `.imovel`.
 * Os selos moram no pé da foto, sobre um degradê: no topo eles caíam dentro da borda que
 * esmaece nas pontas da faixa e apareciam cortados.
 */
export function CardImovel({ imovel }: { imovel: Imovel }) {
	return (
		<li className="lp-card">
			<a className="imovel" href={conversaSobreImovel(imovel)} target="_blank" rel="noopener">
				<div className="imovel-foto">
					{/* entre aspas: a foto da vitrine é URL do storage, normalizada em `lib/vitrine.ts` */}
					<div className="imovel-foto-img" style={{ backgroundImage: `url("${imovel.foto}")` }} />
					<div className="imovel-selos">
						{imovel.selos.map(selo => (
							<span key={selo.rotulo} className={selo.tipo === 'obra' ? 'selo selo-obra' : 'selo'}>
								{selo.tipo === 'ok' && <IconeCheque />}
								{selo.rotulo}
							</span>
						))}
					</div>
				</div>

				<div className="imovel-texto">
					<p className="imovel-bairro">{imovel.bairro}</p>
					<h3 className="imovel-nome">{imovel.nome}</h3>
					{/*
					 * Metragem e entrega ficam separadas de propósito: uma é o que a unidade é hoje, a
					 * outra é uma promessa de data. Empilhar as duas na mesma linha de pontos apaga essa
					 * diferença justamente para quem está comprando o primeiro imóvel e não sabe que
					 * obra atrasa.
					 */}
					{imovel.detalhe && <p className="imovel-detalhe">{imovel.detalhe}</p>}
					{imovel.situacao && <p className="imovel-situacao">{imovel.situacao}</p>}

					<div className="imovel-pe">
						{/* regra fixa: parcela mensal estimada, nunca preço total; sem parcela, nenhum valor */}
						{imovel.parcela !== null && (
							<p className="parcela">
								<span>
									<b className="money">{formatarReais(imovel.parcela)}</b>
									<span className="parcela-mes">/mês</span>
								</span>
								<span className="parcela-nota">parcela estimada</span>
							</p>
						)}
						<span className="imovel-acao" aria-hidden="true">
							<IconeZap tamanho={16} />
							Conversar
						</span>
					</div>
				</div>
			</a>
		</li>
	)
}
