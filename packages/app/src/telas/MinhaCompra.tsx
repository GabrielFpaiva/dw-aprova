import { ChevronRight, MessageCircle } from 'lucide-react'
import type { MeuFinanciamento, MeuInteresse, MinhaNegociacao } from '../api/tipos'
import { diaEMes, type EtapaDaLinha } from '../lib/compra'
import { formatarReais } from '../lib/dinheiro'
import { INTERESSE_ENVIADO } from '../lib/interesse'
import { Botao } from '../ui/Botao'
import { TelaDeAba } from '../ui/TelaDeAba'

type Comum = { aoIr: (caminho: string) => void }

/** 19 · Minha compra — vazia (`UVzIJ`). */
export function MinhaCompraVazia({ aoIr, carregando = false }: Comum & { carregando?: boolean }) {
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={aoIr}>
			{carregando ? (
				<p aria-busy="true" className="text-apoio text-ink-mute">
					Carregando sua compra…
				</p>
			) : (
				<>
					<h2 className="font-bold text-ink text-secao">
						Sua jornada começa quando você encontrar um apartamento
					</h2>
					<p className="text-apoio text-ink-soft">
						Quando você tocar em “Tenho interesse”, a gente passa a acompanhar cada etapa por aqui.
					</p>
					<Botao onClick={() => aoIr('/explorar')}>Ver apartamentos</Botao>
				</>
			)}
		</TelaDeAba>
	)
}

/** 19.1 · Minha compra — interesse enviado (`t31Int`): sem negociação (task 31, decisão 7). */
export function MinhaCompraInteresse({ aoIr, interesse }: Comum & { interesse: MeuInteresse }) {
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={aoIr}>
			<section className="flex flex-col gap-1 rounded-campo bg-surface p-4">
				<h2 className="font-bold text-ink text-secao">{interesse.empreendimentoNome}</h2>
				<p className="text-ink-soft text-nota">{interesse.bairro}</p>
			</section>
			<p className="font-bold text-apoio text-ink">Interesse enviado em {diaEMes(interesse.enviadoEm)}</p>
			<p className="text-apoio text-ink-soft">{INTERESSE_ENVIADO}</p>
		</TelaDeAba>
	)
}

type PropsDaNegociacao = Comum & {
	negociacao: MinhaNegociacao
	empreendimento: { nome: string; bairro: string } | null
	financiamento: MeuFinanciamento | null
	etapas: EtapaDaLinha[]
	/** O botão do corretor, ou da DW quando ele não tem WhatsApp (`contatoDoCorretor`, I5). */
	contato: { rotulo: string; link: string }
	/** Opcional só na PR D (a rota dos documentos nasce na PR E); sem ele, "Documentos" é um item como os outros. */
	aoAbrirDocumentos?: () => void
}

const COR_DO_PONTO: Record<EtapaDaLinha['estado'], string> = {
	feito: 'bg-green-dark',
	atual: 'bg-navy',
	futuro: 'bg-border',
}

/** 20 · Minha compra — negociação ativa (`bN0jI`): o corretor, os números e a linha do tempo. */
export function MinhaCompraNegociacao(p: PropsDaNegociacao) {
	const numeros: [string, string | null][] = p.financiamento
		? [
				['Valor do imóvel', p.financiamento.valorUnidade],
				['Entrada', p.financiamento.entrada],
				['Parcela estimada', p.financiamento.parcelaEstimada],
			]
		: []
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={p.aoIr}>
			<section className="flex flex-col gap-1 rounded-campo bg-surface p-4">
				<p className="font-semibold text-green-dark text-mini">Imóvel ativo</p>
				<h2 className="font-bold text-ink text-secao">{p.empreendimento?.nome ?? 'Seu imóvel'}</h2>
				{p.empreendimento && <p className="text-ink-soft text-nota">{p.empreendimento.bairro}</p>}
			</section>
			{numeros.some(([, valor]) => valor) && (
				<dl className="grid grid-cols-3 gap-2">
					{numeros.map(([rotulo, valor]) =>
						valor ? (
							<div key={rotulo} className="flex flex-col">
								<dt className="text-ink-mute text-mini">{rotulo}</dt>
								<dd className="font-bold text-ink text-nota">{formatarReais(valor)}</dd>
							</div>
						) : null,
					)}
				</dl>
			)}
			<a
				href={p.contato.link}
				target="_blank"
				rel="noreferrer"
				className="flex items-center gap-3 rounded-campo bg-surface p-4"
			>
				<MessageCircle size={22} aria-hidden="true" className="text-green-dark" />
				<span className="flex-1 text-apoio text-ink">{p.contato.rotulo}</span>
			</a>
			<p className="text-ink-soft text-nota">Para trocar de imóvel, fale com seu corretor.</p>
			<h2 className="font-bold text-ink text-secao">Como está sua compra</h2>
			<ol className="flex flex-col gap-3">
				{p.etapas.map(e => (
					<li key={e.titulo} className="flex gap-3">
						<span
							aria-hidden="true"
							className={`mt-1.5 size-3 shrink-0 rounded-full ${COR_DO_PONTO[e.estado]}`}
						/>
						{e.titulo === 'Documentos' && p.aoAbrirDocumentos ? (
							<button
								type="button"
								onClick={p.aoAbrirDocumentos}
								className="flex flex-1 items-center text-left"
							>
								<span className="flex flex-1 flex-col">
									<span className="font-bold text-apoio text-ink">{e.titulo}</span>
									{e.detalhe && <span className="text-ink-soft text-nota">{e.detalhe}</span>}
								</span>
								<ChevronRight size={20} aria-hidden="true" className="text-ink-mute" />
							</button>
						) : (
							<span className="flex flex-col">
								<span
									className={`font-bold text-apoio ${e.estado === 'futuro' ? 'text-ink-mute' : 'text-ink'}`}
								>
									{e.titulo}
								</span>
								{e.detalhe && <span className="text-ink-soft text-nota">{e.detalhe}</span>}
							</span>
						)}
					</li>
				))}
			</ol>
			{p.negociacao.atualizadoEm && (
				<p className="text-ink-mute text-mini">Atualizado em {diaEMes(p.negociacao.atualizadoEm)}</p>
			)}
		</TelaDeAba>
	)
}
