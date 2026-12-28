import {
	etapaDoProcesso,
	juntar,
	motivoDoFollowUp,
	rotuloDocumento,
	tituloDoRetorno,
} from '@shared/notificacao/textos'
import { BaseError } from '@shared/types/BaseError'
import { MAXIMO_DA_COPIA_BYTES } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
import type { DadosDoTitular } from '@titular/repositories/LeiturasDaCopia'
import { Zip, ZipDeflate } from 'fflate'
import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib'
import { injectable } from 'tsyringe-neo'
import { type ArquivoDaCopia, type ArquivoQueFaltou, MontadorDaCopia } from './MontadorDaCopia'

export const NADA_REGISTRADO = 'Nada registrado.'

/** O bloco dos documentos que não entraram no `.zip` — só aparece quando algum faltou. */
export const TITULO_DO_QUE_FALTOU = 'Documentos que não entraram no documentos.zip'

/**
 * O que fica de fora, dito no fim do PDF (spec, "Fora da cópia, e por quê"). Sem a nota, a
 * ausência pareceria esquecimento.
 */
export const NOTA_DO_QUE_FICA_DE_FORA =
	'Fora desta cópia: as notificações internas da equipe, que são mensagens entre funcionários e ' +
	'cujo conteúdo já aparece em "Registro de ações"; os comentários internos dos seus pedidos; o ' +
	'código de notificação dos seus aparelhos, que é técnico e não diz nada sobre você; e o registro ' +
	'técnico de cada mensagem da conversa com a Duda, cujo texto está em "Conversas com a Duda". Os ' +
	'emojis das mensagens aparecem como [emoji]. Os documentos que você enviou estão no arquivo ' +
	'documentos.zip, que acompanha esta cópia.'

/** DW Imóveis opera em João Pessoa, como no carimbo. */
const DATA_E_HORA = new Intl.DateTimeFormat('pt-BR', {
	timeZone: 'America/Fortaleza',
	dateStyle: 'short',
	timeStyle: 'short',
})

const quando = (instante: Date | null): string | null => (instante ? DATA_E_HORA.format(instante) : null)

const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** "R$ 200.000,00". O `numeric` chega como texto; o espaço fino do Intl vira espaço comum na fonte. */
const reais = (valor: string): string => REAIS.format(Number(valor)).replace(/\s/g, ' ')

/** Valor de enum sem rótulo conhecido: `EM_ANALISE` vira "Em analise" — legível, ainda que sem acento. */
function porExtenso(valor: string): string {
	const texto = valor.toLowerCase().replaceAll('_', ' ')
	return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** Por onde a pessoa chegou ao cadastro (`cliente.origem`); `CAPTURA` é o lead da página de contato (task 75). */
const COMO_CHEGOU: Record<string, string> = {
	APP: 'Pelo app',
	HUB: 'Cadastrado pela equipe no Hub',
	// a página de contato e a Duda: os dois deixam só o nome e o WhatsApp
	CAPTURA: 'Deixou o nome e o WhatsApp, sem CPF',
}

/** De onde o lead veio (`OrigemDoLead`), como o "Novo lead" do Hub mostra. */
const ORIGEM_DO_LEAD: Record<string, string> = {
	INDICACAO: 'Indicação',
	PLANTAO_LOJA: 'Plantão/loja',
	INSTAGRAM: 'Instagram',
	FACEBOOK: 'Facebook',
	WHATSAPP: 'WhatsApp',
	SITE: 'Site',
	OUTRO: 'Outro',
}

/** A triagem do lead (`TriagemDoLead`, task 62), com os rótulos da A02 (os nomes da reunião de 08/10, task 94). */
const TRIAGEM_DO_LEAD: Record<string, string> = {
	NOME_LIMPO: 'Nada consta',
	NOME_SUJO: 'Com restrição',
	NOME_LIMPAVEL: 'Pendente',
	CARTA_COM_OUTRO_CORRESPONDENTE: 'Carta com outro correspondente',
	OUTRO: 'Outro',
}

/** Como o follow-up mensal acabou (`EncerramentoDoFollowUp`, task 71). */
const ENCERRAMENTO_DO_FOLLOW_UP: Record<string, string> = {
	SEM_INTERESSE: 'sem interesse',
	RETOMOU: 'voltou a negociar',
}

/** `aaaa-mm-dd` (dia civil, sem hora) como `dd/mm/aaaa`. */
function diaCivil(dia: string): string {
	const [ano, mes, d] = dia.split('-')
	return ano && mes && d ? `${d}/${mes}/${ano}` : dia
}

/** O estado civil declarado (`EstadoCivil`), com os rótulos da A14. */
const ESTADO_CIVIL: Record<string, string> = {
	SOLTEIRO: 'Solteiro(a)',
	CASADO: 'Casado(a)',
	UNIAO_ESTAVEL: 'União estável',
	DIVORCIADO: 'Divorciado(a)',
	VIUVO: 'Viúvo(a)',
}

/** O desfecho como o titular lê; o que o bureau respondeu não é guardado, então não entra. */
const RESULTADO_DA_CONSULTA: Record<string, string> = {
	LIBERADO: 'Crédito liberado para seguir',
	BLOQUEADO: 'Crédito com restrição',
	FALHOU: 'Consulta não concluída',
}

/**
 * O resultado da análise de crédito (`ResultadoAnaliseCredito`, task 65) como o titular lê: o que o
 * banco respondeu, trazido pelo Gerente ou pelo correspondente. Quem registrou não entra.
 */
const RESULTADO_DA_ANALISE: Record<string, string> = {
	APROVADO_30: 'Aprovado, 30% do imóvel',
	APROVADO_25: 'Aprovado, 25% do imóvel',
	RECUSADO: 'Recusado',
	CONDICIONADO: 'Condicionado',
}

/** Quem escreveu cada mensagem da conversa (`AutorMensagem`), como o titular lê. */
const AUTOR_DA_MENSAGEM: Record<string, string> = {
	PESSOA: 'Você',
	BOT: 'Duda (assistente automática)',
	EQUIPE: 'Equipe da DW',
}

const CANAL_DA_CONVERSA: Record<string, string> = {
	INSTAGRAM: 'Instagram',
	WHATSAPP: 'WhatsApp',
	SITE: 'Chat do site',
	APP: 'Chat do app',
}

/** Onde a conversa está (`EstadoConversa`). */
const SITUACAO_DA_CONVERSA: Record<string, string> = {
	QUALIFICANDO: 'Em atendimento pela Duda',
	ENTREGUE: 'Passada a um corretor',
	BARRADA: 'Encerrada pela Duda sem passar a um corretor',
	COM_PESSOA: 'Com a equipe',
	ENCERRADA: 'Encerrada, sem interesse',
}

export const quemEscreveu = (autor: string): string => AUTOR_DA_MENSAGEM[autor] ?? porExtenso(autor)
export const nomeDoCanal = (canal: string): string => CANAL_DA_CONVERSA[canal] ?? porExtenso(canal)
export const situacaoDaConversa = (estado: string): string =>
	SITUACAO_DA_CONVERSA[estado] ?? porExtenso(estado)

const simOuNao = (valor: boolean | null): string | null => (valor === null ? null : valor ? 'Sim' : 'Não')

const TIPO_DO_PEDIDO: Record<string, string> = {
	COPIA: 'Cópia dos dados',
	CORRECAO: 'Correção de dados',
	ELIMINACAO: 'Eliminação de dados',
	COMPARTILHAMENTO: 'Com quem compartilhamos',
}

/** Par rótulo-valor; o valor vazio some da linha em vez de escrever "null". */
const par = (rotulo: string, valor: string | number | null): string | null =>
	valor === null || valor === '' ? null : `${rotulo}: ${valor}`

/** Um item da seção: as linhas que ele ocupa, a primeira em negrito. */
type Item = string[]

interface Secao {
	titulo: string
	itens: Item[]
}

/**
 * As seções, na ordem em que o titular viveu o processo. É uma lista, não um `if` por fonte: a
 * consulta ao Serasa entra aqui quando chegar (spec, "Consultas ao Serasa").
 */
function secoes(d: DadosDoTitular): Secao[] {
	const c = d.cadastro
	const limpo = (linhas: (string | null)[]): Item => linhas.filter((l): l is string => l !== null)
	return [
		{
			titulo: 'Cadastro',
			itens: [
				limpo([
					par('Nome', c.nome),
					par('CPF', c.cpf),
					par('E-mail', c.email),
					par('Telefone', c.telefone),
					par('Endereço', c.endereco),
					par('Como chegou', COMO_CHEGOU[c.origem] ?? porExtenso(c.origem)),
					par('Renda declarada', c.renda && porExtenso(c.renda)),
					par(
						'Renda mensal declarada',
						c.rendaValorCentavos === null ? null : reais(String(c.rendaValorCentavos / 100)),
					),
					par('Estado civil', c.estadoCivil && (ESTADO_CIVIL[c.estadoCivil] ?? porExtenso(c.estadoCivil))),
					// task 84: "não" também é resposta; só some para quem não respondeu
					par('Primeiro imóvel', c.primeiroImovel === null ? null : c.primeiroImovel ? 'Sim' : 'Não'),
					par('Desde', quando(c.desde)),
				]),
			],
		},
		{
			titulo: 'Jornada no app',
			itens: d.jornada.map(j =>
				limpo([
					porExtenso(j.estado),
					par('Documentos enviados', j.documentosEnviados),
					par('Desde', quando(j.desde)),
				]),
			),
		},
		{
			titulo: 'Acompanhamento comercial',
			itens: d.lead.map(l =>
				limpo([
					porExtenso(l.estado),
					par('Desde', quando(l.desde)),
					par('Liberado em', quando(l.liberadoEm)),
					par('Motivo da liberação', l.motivoLiberacao && porExtenso(l.motivoLiberacao)),
					par('Origem', l.origem && (ORIGEM_DO_LEAD[l.origem] ?? porExtenso(l.origem))),
					par('Observação', l.observacao),
					par('Campanha', l.campanha),
					par('Anúncio', l.anuncio),
					par('Link de chegada', l.link),
					par('Triagem', l.triagem && (TRIAGEM_DO_LEAD[l.triagem] ?? porExtenso(l.triagem))),
					par('Sobre a triagem', l.triagemDescricao),
					par('Nome deixado no primeiro contato', l.nome),
					par('WhatsApp deixado no primeiro contato', l.telefone),
				]),
			),
		},
		{
			titulo: 'Conversas com a Duda',
			itens: d.conversas.map(v =>
				limpo([
					juntar(nomeDoCanal(v.canal), `desde ${quando(v.desde)}`),
					par('Situação', situacaoDaConversa(v.estado)),
					v.canal === 'INSTAGRAM'
						? par('Número da conta no Instagram', v.contato)
						: v.canal === 'WHATSAPP'
							? par('WhatsApp da conversa', v.contato)
							: null,
					par('Perfil no Instagram', v.perfil),
					par('Anúncio', v.anuncio),
					par('Nome', v.nome),
					par('WhatsApp', v.telefone),
					par('Renda da família', v.rendaCentavos === null ? null : reais(String(v.rendaCentavos / 100))),
					par('Carteira assinada', simOuNao(v.carteiraAssinada)),
					par('FGTS', simOuNao(v.fgts)),
					par('Restrição no nome', simOuNao(v.restricaoNoNome)),
					par('O que procura', v.interesse),
					par('Por que a Duda chamou a equipe', v.motivoDoChamado),
					...v.mensagens.map(m => `${quando(m.em)} · ${quemEscreveu(m.autor)}: ${m.texto}`),
				]),
			),
		},
		{
			titulo: 'Interesses',
			itens: d.interesses.map(i =>
				limpo([
					i.imovel,
					par('Situação', porExtenso(i.estado)),
					par('Desde', quando(i.desde)),
					par('Encerrado em', quando(i.encerradoEm)),
					par('Observação', i.observacao),
				]),
			),
		},
		{
			titulo: 'Visitas',
			itens: d.visitas.map(v =>
				limpo([
					juntar(v.imovel, quando(v.inicio)),
					par('Local', v.local),
					par('Desfecho', v.desfecho && porExtenso(v.desfecho)),
					par('Encerrada em', quando(v.encerradaEm)),
					...v.remarcacoes.map(r => juntar(`Remarcada de ${quando(r.de)} para ${quando(r.para)}`, r.motivo)),
				]),
			),
		},
		{
			titulo: 'Negociações',
			itens: d.negociacoes.map(n =>
				limpo([
					n.imovel,
					par('Etapa', porExtenso(n.etapa)),
					par('Corretor', n.corretor),
					par('Correspondente', n.correspondente),
					par('Desde', quando(n.desde)),
					par('Encerrada em', quando(n.encerradaEm)),
					par('Motivo do encerramento', n.motivoEncerramento && porExtenso(n.motivoEncerramento)),
					...n.anotacoes.map(a =>
						juntar(`Anotação na linha do tempo por ${a.autor} em ${quando(a.em)}`, a.texto),
					),
				]),
			),
		},
		{
			titulo: 'Consultas de crédito',
			itens: d.consultasDeCredito.map(c =>
				limpo([
					RESULTADO_DA_CONSULTA[c.resultado] ?? porExtenso(c.resultado),
					par('Quando', quando(c.em)),
					par('Pedida por', c.quem ?? 'Reconsulta automática do Hub'),
				]),
			),
		},
		{
			titulo: 'Financiamento',
			itens: d.financiamento.map(p =>
				limpo([
					`Processo ${etapaDoProcesso(p.etapa)}`,
					par('Protocolo', p.protocolo),
					par('Desde', quando(p.desde)),
					p.credito &&
						par(
							'Análise de crédito',
							juntar(
								RESULTADO_DA_ANALISE[p.credito.resultado] ?? porExtenso(p.credito.resultado),
								p.credito.condicao,
								quando(p.credito.em),
							),
						),
					p.credito?.descricao ? par('Descrição da análise', p.credito.descricao) : null,
					...p.simulacoes.map(
						s =>
							`Simulação de ${quando(s.em)}: imóvel de ${reais(s.valorUnidade)}, renda considerada de ` +
							`${reais(s.rendaConsiderada)}, entrada de ${reais(s.entrada)}, subsídio de ${reais(s.subsidio)}, ` +
							`financiamento de ${reais(s.valorFinanciado)}, parcela de ` +
							`${reais(s.parcela)}, ${s.prazoMeses} meses`,
					),
					...p.retornos.map(r =>
						juntar(
							`${tituloDoRetorno(r.tipo)} em ${quando(r.recebidoEm)}`,
							r.descricao,
							r.resolvidoEm &&
								`resolvida em ${quando(r.resolvidoEm)} por ${r.resolvidoPor ?? 'alguém da equipe'}`,
						),
					),
				]),
			),
		},
		{
			titulo: 'Follow-up mensal',
			itens: d.followUps.map(f =>
				limpo([
					`Por ${motivoDoFollowUp(f.motivo)}`,
					par('Desde', quando(f.desde)),
					par('Contatos registrados', f.contatos),
					// o ativo retomado acabou: o titular voltou a negociar (review da #191)
					f.estado === 'ATIVO' && f.retomado
						? par('Encerrado', ENCERRAMENTO_DO_FOLLOW_UP.RETOMOU ?? null)
						: f.estado === 'ATIVO'
							? par('Próximo contato', diaCivil(f.proximoContatoEm))
							: par(
									'Encerrado em',
									juntar(
										quando(f.encerradoEm),
										f.encerramento &&
											(ENCERRAMENTO_DO_FOLLOW_UP[f.encerramento] ?? porExtenso(f.encerramento)),
									),
								),
				]),
			),
		},
		{
			titulo: 'Documentos',
			itens: d.documentos.map(doc =>
				limpo([
					// o personalizado (task 89) vai pelo nome da vaga, que é como o titular o conhece
					doc.nome ?? rotuloDocumento(doc.tipo),
					par('Arquivo', doc.nomeArquivo),
					par('Situação', porExtenso(doc.situacao)),
					par('Enviado por', porExtenso(doc.origem)),
					par('Enviado em', quando(doc.enviadoEm)),
					par('Motivo da devolução', doc.motivoDevolucao),
				]),
			),
		},
		{
			titulo: 'Quem acessou os documentos',
			itens: [
				...d.acessosAosDocumentos.map(a =>
					limpo([
						juntar(rotuloDocumento(a.documento), porExtenso(a.acao)),
						par('Quem', a.quem ?? 'Sistema'),
						par('Quando', quando(a.em)),
						par('Finalidade', a.finalidade && juntar(porExtenso(a.finalidade), a.descricao)),
					]),
				),
				...d.concessoesDeAcesso.map(a =>
					limpo([
						'Acesso concedido aos documentos',
						par('A quem', a.quem),
						par('Motivo', a.motivo),
						par('Até', a.ate ? quando(a.ate) : 'enquanto a pré-análise estiver aberta'),
					]),
				),
			],
		},
		{
			titulo: 'Registro de ações',
			itens: d.registroDeAcoes.map(a =>
				limpo([
					porExtenso(a.acao),
					par('Quem', juntar(a.quem ?? 'Sistema', a.papel && porExtenso(a.papel))),
					par('Quando', quando(a.em)),
				]),
			),
		},
		{
			titulo: 'Aparelhos',
			itens: d.aparelhos.map(a =>
				limpo([porExtenso(a.plataforma), par('Registrado em', quando(a.registradoEm))]),
			),
		},
		{
			titulo: 'Pedidos sobre seus dados',
			itens: d.pedidos.map(p =>
				limpo([
					TIPO_DO_PEDIDO[p.tipo] ?? porExtenso(p.tipo),
					par('Situação', porExtenso(p.estado)),
					par('Recebido em', quando(p.recebidoEm)),
					...p.respostas.map(r => `Resposta de ${quando(r.em)}: ${r.texto}`),
				]),
			),
		},
	]
}

const GRAFEMAS = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' })
/** Desenho de emoji, bandeira (dois indicadores regionais) e tecla (`1️⃣`, com o U+20E3). */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u

const A4: [number, number] = [595, 842]
const MARGEM = 48
const LARGURA_UTIL = A4[0] - MARGEM * 2
const CORPO = 9.5
const ENTRELINHA = 13
const PRETO = rgb(0.1, 0.1, 0.1)
const CINZA = rgb(0.4, 0.4, 0.4)

/**
 * Página e cursor. `linha` quebra por largura e pula de página sozinha — é o renderizador de texto
 * simples que a spec pede, sem tabela nem layout.
 */
class Folha {
	private pagina: PDFPage
	private y = 0
	private readonly conjuntos = new Map<PDFFont, Set<number>>()

	constructor(
		private readonly documento: PDFDocument,
		private readonly fonte: PDFFont,
		private readonly negrito: PDFFont,
	) {
		this.pagina = this.novaPagina()
	}

	private novaPagina(): PDFPage {
		this.pagina = this.documento.addPage(A4)
		this.y = A4[1] - MARGEM
		return this.pagina
	}

	/**
	 * A Helvetica padrão só desenha o que o WinAnsi tem; um emoji no nome ou na observação
	 * derrubaria a cópia inteira. O emoji vira `[emoji]`, um por desenho (com tom de pele, família
	 * e bandeira juntos): um `?` no lugar de "tenho 👍" pareceria pergunta. O resto que ela não
	 * desenha vira `?`, letra por letra. O til escrito separado da letra se junta a ela antes.
	 */
	private desenhavel(texto: string, fonte: PDFFont): string {
		const conhecidos = this.caracteres(fonte)
		const desenha = (caractere: string) => conhecidos.has(caractere.codePointAt(0) ?? 0)
		let saida = ''
		for (const { segment } of GRAFEMAS.segment(texto.normalize('NFC').replace(/\s+/g, ' '))) {
			const caracteres = Array.from(segment)
			if (caracteres.every(desenha)) saida += segment
			else if (EMOJI.test(segment)) saida += '[emoji]'
			else saida += caracteres.map(c => (desenha(c) ? c : '?')).join('')
		}
		return saida
	}

	private caracteres(fonte: PDFFont): Set<number> {
		const conhecido = this.conjuntos.get(fonte)
		if (conhecido) return conhecido
		const novo = new Set(fonte.getCharacterSet())
		this.conjuntos.set(fonte, novo)
		return novo
	}

	private quebrar(texto: string, fonte: PDFFont, tamanho: number): string[] {
		const linhas: string[] = []
		let atual = ''
		for (const palavra of texto.split(' ')) {
			const tentativa = atual ? `${atual} ${palavra}` : palavra
			if (fonte.widthOfTextAtSize(tentativa, tamanho) <= LARGURA_UTIL) {
				atual = tentativa
				continue
			}
			if (atual) linhas.push(atual)
			// Palavra maior que a linha (um UUID, um e-mail longo) é cortada por caractere.
			atual = ''
			for (const caractere of palavra) {
				if (atual && fonte.widthOfTextAtSize(atual + caractere, tamanho) > LARGURA_UTIL) {
					linhas.push(atual)
					atual = ''
				}
				atual += caractere
			}
		}
		if (atual) linhas.push(atual)
		return linhas
	}

	linha(texto: string, opcoes: { negrito?: boolean; tamanho?: number; cor?: typeof PRETO } = {}): void {
		const fonte = opcoes.negrito ? this.negrito : this.fonte
		const tamanho = opcoes.tamanho ?? CORPO
		const altura = Math.max(ENTRELINHA, tamanho * 1.35)
		for (const pedaco of this.quebrar(this.desenhavel(texto, fonte), fonte, tamanho)) {
			if (this.y - altura < MARGEM) this.novaPagina()
			this.y -= altura
			this.pagina.drawText(pedaco, {
				x: MARGEM,
				y: this.y,
				size: tamanho,
				font: fonte,
				color: opcoes.cor ?? PRETO,
			})
		}
	}

	espaco(pontos: number): void {
		this.y -= pontos
	}
}

/**
 * O `dados.pdf` com `pdf-lib` e o `documentos.zip` com `fflate` em streaming (`Zip` + `ZipDeflate`).
 */
@injectable()
export class PdfLibMontadorDaCopia extends MontadorDaCopia {
	async pdf(dados: DadosDoTitular, geradoEm: Date, faltaram: ArquivoQueFaltou[] = []): Promise<Uint8Array> {
		const documento = await PDFDocument.create()
		documento.setTitle('Cópia dos seus dados — DW Imóveis')
		documento.setCreationDate(geradoEm)
		const folha = new Folha(
			documento,
			await documento.embedFont(StandardFonts.Helvetica),
			await documento.embedFont(StandardFonts.HelveticaBold),
		)

		folha.linha('Cópia dos seus dados', { negrito: true, tamanho: 18 })
		folha.linha(`DW Imóveis · gerada em ${quando(geradoEm)}`, { cor: CINZA })
		folha.espaco(8)

		for (const secao of secoes(dados)) {
			folha.espaco(10)
			folha.linha(secao.titulo, { negrito: true, tamanho: 12.5 })
			folha.espaco(2)
			if (secao.itens.length === 0) folha.linha(NADA_REGISTRADO, { cor: CINZA })
			for (const [indice, item] of secao.itens.entries()) {
				if (indice > 0) folha.espaco(5)
				for (const [n, texto] of item.entries()) folha.linha(texto, { negrito: n === 0 && item.length > 1 })
			}
		}

		if (faltaram.length > 0) {
			folha.espaco(10)
			folha.linha(TITULO_DO_QUE_FALTOU, { negrito: true, tamanho: 12.5 })
			folha.espaco(2)
			for (const arquivo of faltaram) {
				folha.linha(`${rotuloDocumento(arquivo.tipo)} · ${arquivo.nomeArquivo}: ${arquivo.motivo}`)
			}
		}

		folha.espaco(16)
		folha.linha(NOTA_DO_QUE_FICA_DE_FORA, { cor: CINZA, tamanho: 8.5 })

		return documento.save()
	}

	zip(arquivos: AsyncIterable<ArquivoDaCopia>, limite = MAXIMO_DA_COPIA_BYTES): ReadableStream<Uint8Array> {
		const iterador = arquivos[Symbol.asyncIterator]()
		let prontos: Uint8Array[] = []
		let total = 0
		let terminou = false
		// Objeto, e não `let`: o TS estreitaria um `let` a `null` dentro do `pull`.
		const estado: { falha: Error | null } = { falha: null }
		// `ZipDeflate` é síncrono: o `push` de um arquivo já entrega os pedaços compactados aqui.
		const zip = new Zip((erro, pedaco, final) => {
			if (erro) {
				estado.falha = erro
				return
			}
			prontos.push(pedaco)
			total += pedaco.byteLength
			if (final) terminou = true
		})

		return new ReadableStream<Uint8Array>({
			async pull(controle) {
				while (prontos.length === 0 && !terminou && !estado.falha) {
					const proximo = await iterador.next()
					if (proximo.done) {
						zip.end()
						break
					}
					const entrada = new ZipDeflate(proximo.value.nome, { level: 6 })
					zip.add(entrada)
					entrada.push(proximo.value.bytes, true)
					if (total > limite) break
				}
				if (estado.falha) {
					controle.error(estado.falha)
					return
				}
				if (total > limite) {
					await iterador.return?.()
					controle.error(new BaseError<ApplicationErrors>('COPIA_GRANDE_DEMAIS', { limite }))
					return
				}
				for (const pedaco of prontos) controle.enqueue(pedaco)
				prontos = []
				if (terminou) controle.close()
			},
			async cancel() {
				zip.terminate()
				await iterador.return?.()
			},
		})
	}
}
