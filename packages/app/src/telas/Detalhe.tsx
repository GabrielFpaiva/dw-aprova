import { ArrowLeft } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Empreendimento, Faixa } from '../api/tipos'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { formatarReais } from '../lib/dinheiro'
import { enderecoCompleto, linkDoMapa } from '../lib/endereco'
import { textoDaFaixa } from '../lib/imovel'
import { Botao } from '../ui/Botao'
import { Carregando } from '../ui/Carregando'
import { Foto } from '../ui/Foto'

type Props = {
	/** `undefined` enquanto lê: a foto vira o bloco `ph-warm`, e o Voltar já funciona. */
	empreendimento: Empreendimento | undefined
	/** Quartos e metragem vêm da vitrine (o detalhe não tem a faixa); sem ela, a linha some. */
	faixa?: { quartos: Faixa; metragem: Faixa }
	aoVoltar: () => void
	aoTerInteresse: () => void
}

const Divisor = () => <div className="h-px w-full bg-divider" />

/**
 * 16 · Detalhe do imóvel (`y8fQz`), sem o assistente e sem "Em obras" (Ruling da PR B). O "A partir de" é o valor do
 * empreendimento (task 93, I2): sem valor, o bloco some, e o preço nunca sai das unidades, que ninguém cadastra.
 * A galeria rola de lado, com o contador "1 / N" e um ponto por foto (o pen desenha quatro pontos para "1 / 8").
 */
export function Detalhe({ empreendimento: e, faixa, aoVoltar, aoTerInteresse }: Props) {
	const [indice, setIndice] = useState(0)
	const fotos = e?.galeria ?? []
	const caracteristicas = e?.caracteristicas ?? []
	const meta = faixa ? textoDaFaixa(faixa.quartos, faixa.metragem) : ''
	const local = [e?.endereco.bairro, e?.endereco.cidade]
		.map(parte => parte?.trim())
		.filter(Boolean)
		.join(', ')
	const descricao = e?.descricao?.trim() ?? ''
	// sem rua, o bloco só repetiria o bairro e a cidade da linha do topo
	const endereco = e?.endereco.logradouro.trim() ? enderecoCompleto(e.endereco) : null
	return (
		<main className="flex min-h-full flex-col bg-bg-warm">
			<div className="topo-seguro bg-ph-warm" />
			<div className="relative h-71.5 w-full shrink-0 bg-ph-warm">
				{fotos.length > 0 ? (
					<div
						className="sem-barra-de-rolagem absolute inset-0 flex snap-x snap-mandatory overflow-x-auto"
						onScroll={ev => {
							const { scrollLeft, clientWidth } = ev.currentTarget
							if (clientWidth > 0) setIndice(Math.round(scrollLeft / clientWidth))
						}}
					>
						{fotos.map((src, i) => (
							<Foto
								key={src}
								src={src}
								carregar={i === 0 ? 'eager' : 'lazy'}
								className="h-full w-full shrink-0 snap-center"
							/>
						))}
					</div>
				) : (
					<Foto src={undefined} className="absolute inset-0" />
				)}
				<div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
					<div className="flex items-center justify-between">
						<button
							type="button"
							onClick={aoVoltar}
							aria-label="Voltar"
							className="pointer-events-auto flex size-10.5 items-center justify-center rounded-full bg-surface text-ink"
						>
							<ArrowLeft weight="bold" size={20} aria-hidden="true" />
						</button>
						{fotos.length > 0 && (
							<span className="rounded-full bg-surface px-3 py-1.5 font-semibold text-ink text-legenda leading-natural">
								{Math.min(indice, fotos.length - 1) + 1} / {fotos.length}
							</span>
						)}
					</div>
					{fotos.length > 1 && (
						<div className="flex items-center justify-center gap-1.75" aria-hidden="true">
							{fotos.map((src, i) => (
								<span
									key={src}
									className={
										i === indice ? 'size-2 rounded-full bg-surface' : 'size-1.5 rounded-full bg-surface/50'
									}
								/>
							))}
						</div>
					)}
				</div>
			</div>
			{e ? (
				<>
					<div className="flex flex-col gap-4.5 px-6 pt-5.5">
						<div className="flex flex-col gap-1.25">
							{local && <p className="font-semibold text-ink-soft text-nota leading-natural">{local}</p>}
							<h1 className="font-bold text-ink text-nome-do-imovel">{e.nome}</h1>
							{meta && <p className="text-corpo text-ink-soft leading-aviso">{meta}</p>}
						</div>
						{e.valor && (
							<>
								<Divisor />
								<div className="flex flex-col gap-1">
									<p className="font-semibold text-ink-soft text-nota leading-natural">A partir de</p>
									<p className="font-bold text-ink text-preco">{formatarReais(e.valor)}</p>
									<p className="text-ink-mute text-legenda">O valor final depende da sua análise.</p>
								</div>
							</>
						)}
						{descricao && (
							<>
								<Divisor />
								<div className="flex flex-col gap-1.75">
									<h2 className="font-bold text-campo text-ink leading-natural">Sobre o empreendimento</h2>
									<p className="whitespace-pre-line text-corpo text-ink-soft leading-normal">{descricao}</p>
								</div>
							</>
						)}
						{caracteristicas.length > 0 && (
							<>
								<Divisor />
								<div className="flex flex-col gap-1.75">
									<h2 className="font-bold text-campo text-ink leading-natural">No condomínio</h2>
									<p className="text-corpo text-ink-soft leading-normal">{caracteristicas.join(' · ')}</p>
								</div>
							</>
						)}
						{endereco && (
							<>
								<Divisor />
								<div className="flex flex-col gap-1.75">
									<h2 className="font-bold text-campo text-ink leading-natural">Endereço</h2>
									<p className="text-corpo text-ink-soft leading-normal">{endereco}</p>
									<a
										href={linkDoMapa(e.nome, endereco)}
										target="_blank"
										rel="noreferrer"
										className="-my-2.5 flex min-h-11 items-center self-start font-bold text-corpo text-green-dark leading-natural underline"
									>
										Ver no mapa
									</a>
								</div>
							</>
						)}
					</div>
					{/* mt-auto: com poucos dados (o cadastro de produção em 24/11), o "Tenho interesse" fica no pé da tela, não
					    colado no nome; e não pula quando os dados da API chegam sobre a prévia da vitrine */}
					{/* o .pe-seguro (CSS fora das camadas) zera o `pb` do mesmo elemento: fica no de fora, o respiro no de dentro */}
					<div className="pe-seguro mt-auto">
						<div className="flex flex-col items-center gap-2 px-6 pt-3.5 pb-6.5">
							{/* isolate: no WebKit, filho com transform escapa do recorte redondo sem contexto de empilhamento próprio */}
							<a
								href={WHATSAPP_DA_DW}
								target="_blank"
								rel="noreferrer"
								aria-label="Falar com a assistente da DW no WhatsApp"
								className="isolate block size-18 self-end overflow-hidden rounded-full bg-green-soft shadow-cartao"
							>
								<img
									src="/mascote/corretor-celular.png"
									alt=""
									className="size-full origin-top -translate-x-2.5 scale-200 object-cover object-top"
								/>
							</a>
							<Botao onClick={aoTerInteresse}>Tenho interesse</Botao>
						</div>
					</div>
				</>
			) : (
				<Carregando texto="Carregando o imóvel…" className="flex-1 justify-center" />
			)}
		</main>
	)
}
