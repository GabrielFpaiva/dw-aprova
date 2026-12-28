import { describe, expect, it } from 'bun:test'
import { AutorMensagem, Canal, EstadoConversa } from '@atendimento/enums'
import { EtapaProcesso } from '@financiamento/enums'
import { etapaDoProcesso } from '@shared/notificacao/textos'
import { erroDe } from '@test/support/erro'
import type { DadosDoTitular } from '@titular/repositories/LeiturasDaCopia'
import { unzipSync } from 'fflate'
import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib'
import { nomeNoZip } from './MontadorDaCopia'
import {
	NADA_REGISTRADO,
	NOTA_DO_QUE_FICA_DE_FORA,
	nomeDoCanal,
	PdfLibMontadorDaCopia,
	quemEscreveu,
	situacaoDaConversa,
	TITULO_DO_QUE_FALTOU,
} from './PdfLibMontadorDaCopia'

const SECOES = [
	'Cadastro',
	'Jornada no app',
	'Acompanhamento comercial',
	'Conversas com a Duda',
	'Interesses',
	'Visitas',
	'Negociações',
	'Consultas de crédito',
	'Financiamento',
	'Follow-up mensal',
	'Documentos',
	'Quem acessou os documentos',
	'Registro de ações',
	'Aparelhos',
	'Pedidos sobre seus dados',
]

const DIA = new Date('2026-09-10T15:00:00Z')

function vazio(): DadosDoTitular {
	return {
		cadastro: {
			nome: 'Ana Souza',
			cpf: '52998224725',
			email: 'ana@dw.com',
			telefone: null,
			endereco: null,
			origem: 'APP',
			desde: DIA,
			renda: null,
			rendaValorCentavos: null,
			estadoCivil: null,
			primeiroImovel: null,
		},
		jornada: [],
		lead: [],
		conversas: [],
		interesses: [],
		visitas: [],
		negociacoes: [],
		financiamento: [],
		followUps: [],
		consultasDeCredito: [],
		documentos: [],
		acessosAosDocumentos: [],
		concessoesDeAcesso: [],
		registroDeAcoes: [],
		aparelhos: [],
		pedidos: [],
		arquivos: [],
	}
}

function cheio(): DadosDoTitular {
	return {
		...vazio(),
		cadastro: {
			...vazio().cadastro,
			renda: 'FORMAL_E_INFORMAL',
			rendaValorCentavos: 480000,
			estadoCivil: 'UNIAO_ESTAVEL',
			primeiroImovel: true,
		},
		jornada: [{ estado: 'DOCUMENTOS', documentosEnviados: 3, desde: DIA }],
		lead: [
			{
				estado: 'NOVO',
				motivoLiberacao: null,
				liberadoEm: null,
				desde: DIA,
				origem: 'PLANTAO_LOJA',
				observacao: 'liga depois das 18h',
				campanha: null,
				anuncio: null,
				link: null,
				triagem: 'NOME_LIMPAVEL',
				triagemDescricao: 'pendência pequena',
				nome: null,
				telefone: null,
			},
		],
		conversas: [
			{
				canal: 'INSTAGRAM',
				contato: '1784',
				estado: 'ENTREGUE',
				desde: DIA,
				anuncio: null,
				nome: 'Ana',
				telefone: null,
				rendaCentavos: null,
				carteiraAssinada: null,
				fgts: null,
				restricaoNoNome: null,
				interesse: null,
				perfil: null,
				motivoDoChamado: null,
				mensagens: [{ autor: 'PESSOA', texto: 'oi', em: DIA }],
			},
		],
		interesses: [
			{
				imovel: 'Reserva · A · 704',
				estado: 'ATIVO',
				observacao: 'quer varanda 🌿',
				desde: DIA,
				encerradoEm: null,
			},
		],
		visitas: [
			{
				imovel: 'Reserva · A · 704',
				inicio: DIA,
				local: 'stand',
				desfecho: null,
				encerradaEm: null,
				remarcacoes: [{ de: DIA, para: DIA, motivo: 'chuva' }],
			},
		],
		negociacoes: [
			{
				imovel: 'Reserva · A · 704',
				etapa: 'PROPOSTA',
				corretor: 'Corretor',
				correspondente: null,
				desde: DIA,
				encerradaEm: null,
				motivoEncerramento: null,
				anotacoes: [{ texto: 'cliente junta o 13º', autor: 'Rodrigo', em: DIA }],
			},
		],
		consultasDeCredito: [{ em: DIA, resultado: 'LIBERADO', quem: null }],
		financiamento: [
			{
				etapa: 'EM_ANALISE',
				protocolo: 'P-1',
				desde: DIA,
				credito: { resultado: 'APROVADO_25', condicao: null, em: DIA },
				simulacoes: [
					{
						valorUnidade: '250000.00',
						rendaConsiderada: '6000.00',
						entrada: '30000.00',
						subsidio: '12000.00',
						valorFinanciado: '200000.00',
						parcela: '1500.00',
						prazoMeses: 360,
						em: DIA,
					},
				],
				retornos: [
					{
						tipo: 'EXIGENCIA',
						descricao: 'comprovante novo',
						recebidoEm: DIA,
						resolvidoEm: DIA,
						resolvidoPor: 'Rodrigo',
					},
				],
			},
		],
		followUps: [
			{
				motivo: 'CREDITO_CONDICIONADO',
				estado: 'ATIVO',
				proximoContatoEm: '2026-10-10',
				contatos: 0,
				desde: DIA,
				encerradoEm: null,
				encerramento: null,
				retomado: false,
			},
			{
				motivo: 'MOTIVO_NOVO',
				estado: 'ENCERRADO',
				proximoContatoEm: '2026-09-01',
				contatos: 2,
				desde: DIA,
				encerradoEm: DIA,
				encerramento: 'SEM_INTERESSE',
				retomado: false,
			},
			{
				motivo: 'DESISTENCIA_PELA_PARCELA',
				estado: 'ATIVO',
				proximoContatoEm: '2026-10-15',
				contatos: 0,
				desde: DIA,
				encerradoEm: null,
				encerramento: null,
				retomado: true,
			},
		],
		documentos: [
			{
				tipo: 'RG_CPF',
				situacao: 'DEVOLVIDO',
				origem: 'APP',
				nomeArquivo: 'rg.pdf',
				enviadoEm: DIA,
				motivoDevolucao: 'foto ilegível',
			},
		],
		acessosAosDocumentos: [
			{
				documento: 'RG_CPF',
				quem: 'Correspondente',
				acao: 'DOWNLOAD',
				finalidade: 'OUTRO',
				descricao: 'pedido do cartório',
				em: DIA,
			},
		],
		registroDeAcoes: [{ acao: 'registrar_contato', quem: null, papel: null, em: DIA }],
		aparelhos: [{ plataforma: 'ANDROID', registradoEm: DIA }],
		pedidos: [
			{ tipo: 'COPIA', estado: 'RESPONDIDO', recebidoEm: DIA, respostas: [{ texto: 'Segue.', em: DIA }] },
		],
	}
}

/** O texto corrido: as linhas quebram nos espaços, e juntá-las devolve a frase inteira. */
const corridoDe = (texto: string[]) => texto.join(' ')

/**
 * O texto que o PDF desenha: cada `<hex> Tj` dos streams de conteúdo, em WinAnsi. O `pdf-lib`
 * não extrai texto; isto basta para ver títulos e frases curtas (as longas quebram de linha).
 */
async function textoDoPdf(bytes: Uint8Array): Promise<string[]> {
	const documento = await PDFDocument.load(bytes)
	const winAnsi = new TextDecoder('windows-1252')
	const trechos: string[] = []
	for (const [, objeto] of documento.context.enumerateIndirectObjects()) {
		if (!(objeto instanceof PDFRawStream)) continue
		const conteudo = winAnsi.decode(decodePDFRawStream(objeto).decode())
		for (const [, hex] of conteudo.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) {
			trechos.push(winAnsi.decode(Uint8Array.from(hex?.match(/../g) ?? [], par => Number.parseInt(par, 16))))
		}
	}
	return trechos
}

async function* deLista(arquivos: { nome: string; bytes: Uint8Array }[]) {
	for (const arquivo of arquivos) yield arquivo
}

const bytesDe = async (stream: ReadableStream<Uint8Array>) =>
	new Uint8Array(await new Response(stream).arrayBuffer())

describe('PdfLibMontadorDaCopia · o dados.pdf', () => {
	const montador = new PdfLibMontadorDaCopia()

	it('abre no pdf-lib e tem as 13 seções, na ordem', async () => {
		const texto = await textoDoPdf(await montador.pdf(vazio(), DIA))
		const titulos = texto.filter(t => SECOES.includes(t))
		expect(titulos).toEqual(SECOES)
	})

	it('seção vazia diz "nada registrado" em vez de sumir', async () => {
		const texto = await textoDoPdf(await montador.pdf(vazio(), DIA))
		// Todas menos o cadastro, que sempre existe.
		expect(texto.filter(t => t === NADA_REGISTRADO)).toHaveLength(SECOES.length - 1)
		expect(texto).toContain('CPF: 52998224725')
	})

	it('o lead da página de contato (task 75): sem CPF, com o nome e o WhatsApp que deixou', async () => {
		const dados = vazio()
		dados.cadastro = { ...dados.cadastro, cpf: null, email: null, telefone: '83998765432', origem: 'CAPTURA' }
		dados.lead = [
			{
				estado: 'NOVO',
				motivoLiberacao: null,
				liberadoEm: null,
				desde: DIA,
				origem: 'INSTAGRAM',
				observacao: null,
				campanha: 'lancamento',
				anuncio: null,
				link: null,
				triagem: null,
				triagemDescricao: null,
				nome: 'Ana Souza',
				telefone: '83998765432',
			},
		]
		const texto = await textoDoPdf(await montador.pdf(dados, DIA))
		expect(texto.some(t => t.startsWith('CPF'))).toBe(false)
		// o lead da Duda também não tem CPF, e não veio pela página de contato: o rótulo não diz por onde
		expect(texto).toContain('Como chegou: Deixou o nome e o WhatsApp, sem CPF')
		expect(texto).toContain('WhatsApp deixado no primeiro contato: 83998765432')
		expect(corridoDe(texto)).not.toContain('página de contato')
		expect(texto).toContain('Campanha: lancamento')
	})

	/** Task 84: "não é o primeiro" também é resposta; sem resposta (cliente de antes), a linha não aparece. */
	it('o primeiro imóvel diz Não quando o cliente respondeu não, e some sem resposta', async () => {
		const nao = vazio()
		nao.cadastro.primeiroImovel = false
		expect(corridoDe(await textoDoPdf(await montador.pdf(nao, DIA)))).toContain('Primeiro imóvel: Não')
		expect(corridoDe(await textoDoPdf(await montador.pdf(vazio(), DIA)))).not.toContain('Primeiro imóvel')
	})

	it('o documento que não entrou no zip aparece no PDF, com o motivo e sem o conteúdo', async () => {
		const faltou = { tipo: 'FGTS', nomeArquivo: 'fgts.pdf', motivo: 'o arquivo não foi encontrado.' }
		const texto = await textoDoPdf(await montador.pdf(vazio(), DIA, [faltou]))
		expect(texto).toContain(TITULO_DO_QUE_FALTOU)
		expect(texto).toContain('Extrato do FGTS · fgts.pdf: o arquivo não foi encontrado.')

		const semFalta = await textoDoPdf(await montador.pdf(vazio(), DIA))
		expect(semFalta).not.toContain(TITULO_DO_QUE_FALTOU)
	})

	it('com tudo preenchido, nenhuma seção vazia; o que a fonte não desenha vira "?"', async () => {
		const texto = await textoDoPdf(await montador.pdf(cheio(), DIA))
		expect(texto).not.toContain(NADA_REGISTRADO)
		expect(texto).toContain('Observação: quer varanda [emoji]')
		// O que o "Novo lead" guardou é dado do titular (task 18): origem com rótulo e a observação.
		expect(texto).toContain('Origem: Plantão/loja')
		expect(texto).toContain('Observação: liga depois das 18h')
		// Os nomes da triagem da reunião de 08/10 (task 94): "Nome limpável" virou "Pendente".
		expect(texto).toContain('Triagem: Pendente')
		// A etapa personalizada da linha do tempo (task 67): o texto, quem escreveu e quando.
		expect(corridoDe(texto)).toContain('Anotação na linha do tempo por Rodrigo')
		expect(corridoDe(texto)).toContain('cliente junta o 13º')
		expect(texto).toContain('Registrar contato')
		expect(texto).toContain('Crédito liberado para seguir')
		expect(texto).toContain('Motivo da devolução: foto ilegível')
		expect(corridoDe(texto)).toContain('resolvida em')
		expect(corridoDe(texto)).toContain('por Rodrigo')
		// Download por "outro" motivo leva a descrição que quem baixou escreveu.
		expect(texto).toContain('Finalidade: Outro · pedido do cartório')
		expect(texto).toContain('Pedida por: Reconsulta automática do Hub')
		// A simulação sai com todos os valores guardados (o texto quebra de linha nos espaços).
		const corrido = texto.join(' ')
		for (const valor of [
			'imóvel de R$ 250.000,00',
			'renda considerada de R$ 6.000,00',
			'entrada de R$ 30.000,00',
			'subsídio de R$ 12.000,00',
			'financiamento de R$ 200.000,00',
			'parcela de R$ 1.500,00',
		])
			expect(corrido).toContain(valor)
		// A renda declarada é dado do cliente (spec 2026-09-28): tipo e valor no cadastro.
		expect(corrido).toContain('Renda declarada: Formal e informal')
		expect(corrido).toContain('Renda mensal declarada: R$ 4.800,00')
		// O estado civil declarado (task 57), com o rótulo da A14.
		expect(corrido).toContain('Estado civil: União estável')
		// "É o seu primeiro imóvel?" (task 84), respondido no cadastro.
		expect(corrido).toContain('Primeiro imóvel: Sim')
		// O follow-up mensal (task 71): o motivo por extenso (o desconhecido, legível), o próximo contato
		// como dia civil e o encerramento.
		expect(corrido).toContain('Por crédito condicionado')
		expect(corrido).toContain('Próximo contato: 10/10/2026')
		expect(corrido).toContain('Por motivo novo')
		expect(corrido).toContain('sem interesse')
		// O ativo retomado (o titular voltou a negociar) acabou, sem próximo contato (review da #191).
		expect(corrido).toContain('Encerrado: voltou a negociar')
		expect(corrido).not.toContain('Próximo contato: 15/10/2026')
		// O FGTS é documento do cliente, não valor da simulação (Gabriel, 23/09).
		expect(corrido).not.toContain('FGTS de')
		expect(texto.some(t => t.startsWith('Fora desta cópia'))).toBe(true)
	})

	/**
	 * Review da #185: o processo encerrado pela análise de crédito saía como "Processo
	 * CREDITO_NAO_APROVADO", sem o resultado; o cancelado, como "Processo CANCELADO".
	 */
	/** Task 89 (review da #222): o personalizado sai pelo nome da vaga, e não pelo rótulo genérico. */
	it('o documento personalizado aparece pelo nome que alguém deu a ele', async () => {
		const texto = corridoDe(
			await textoDoPdf(
				await montador.pdf(
					{
						...vazio(),
						documentos: [
							{
								tipo: 'PERSONALIZADO',
								nome: 'Declaração do empregador',
								situacao: 'APROVADO',
								origem: 'WHATSAPP',
								nomeArquivo: 'declaracao.pdf',
								enviadoEm: DIA,
								motivoDevolucao: null,
							},
						],
					},
					DIA,
				),
			),
		)
		expect(texto).toContain('Declaração do empregador')
		expect(texto).not.toContain('Documento personalizado')
	})

	it('o processo diz a etapa por extenso e a análise de crédito, com a condição', async () => {
		const processo = (etapa: string, credito: DadosDoTitular['financiamento'][number]['credito']) => ({
			etapa,
			protocolo: null,
			desde: DIA,
			credito,
			simulacoes: [],
			retornos: [],
		})
		const texto = corridoDe(
			await textoDoPdf(
				await montador.pdf(
					{
						...vazio(),
						financiamento: [
							processo('CREDITO_NAO_APROVADO', {
								resultado: 'CONDICIONADO',
								condicao: 'Entrada mínima de R$ 20 mil',
								em: DIA,
							}),
							processo('CANCELADO', null),
							processo('SIMULACAO', { resultado: 'APROVADO_30', condicao: null, em: DIA }),
							processo('ANALISE_CREDITO', {
								resultado: 'APROVADO_25',
								condicao: null,
								em: DIA,
								descricao: 'Consulta no sistema do banco',
							}),
						],
					},
					DIA,
				),
			),
		)
		// Task 96: a descrição da análise é dado do titular, e vai à cópia; o print, não (é arquivo do banco).
		expect(texto).toContain('Descrição da análise: Consulta no sistema do banco')
		expect(texto).toContain('Processo com o crédito não aprovado')
		expect(texto).toContain('Análise de crédito: Condicionado · Entrada mínima de R$ 20 mil')
		expect(texto).toContain('Processo cancelado')
		expect(texto).toContain('Análise de crédito: Aprovado, 30% do imóvel')
		expect(texto).not.toMatch(/CREDITO_NAO_APROVADO|CANCELADO|CONDICIONADO|APROVADO_30/)
	})

	/** Toda etapa do enum tem texto: etapa nova sem rótulo chegaria crua ao PDF do titular. */
	it('toda etapa do processo tem texto por extenso', () => {
		for (const etapa of Object.values(EtapaProcesso)) expect(etapaDoProcesso(etapa)).not.toBe(etapa)
	})
})

describe('PdfLibMontadorDaCopia · a conversa com a Duda (D-33)', () => {
	const montador = new PdfLibMontadorDaCopia()
	const conversa = (
		dados: Partial<DadosDoTitular['conversas'][number]> = {},
	): DadosDoTitular['conversas'][number] => ({
		canal: 'INSTAGRAM',
		contato: '17841400000000001',
		estado: 'ENTREGUE',
		desde: DIA,
		anuncio: '120210 · Mangabeira 2 quartos',
		nome: 'Carla Souza',
		telefone: '83998765432',
		rendaCentavos: 480000,
		carteiraAssinada: true,
		fgts: false,
		restricaoNoNome: false,
		interesse: '2 quartos em Mangabeira',
		perfil: 'Carla (@carla.m)',
		motivoDoChamado: 'Quis negociar o valor da entrada',
		mensagens: [
			{ autor: 'PESSOA', texto: 'quero um apê', em: DIA },
			{ autor: 'BOT', texto: 'Qual a renda da família?', em: DIA },
			{ autor: 'EQUIPE', texto: 'Oi, sou o corretor', em: DIA },
		],
		...dados,
	})
	const pdfCom = async (conversas: DadosDoTitular['conversas']) =>
		corridoDe(await textoDoPdf(await montador.pdf({ ...vazio(), conversas }, DIA)))

	it('mostra o que a Duda anotou, o anúncio e o número da conta no Instagram', async () => {
		const texto = await pdfCom([conversa()])
		for (const trecho of [
			'Instagram',
			'Situação: Passada a um corretor',
			'Número da conta no Instagram: 17841400000000001',
			'Anúncio: 120210 · Mangabeira 2 quartos',
			'Nome: Carla Souza',
			'WhatsApp: 83998765432',
			'Renda da família: R$ 4.800,00',
			'Carteira assinada: Sim',
			'FGTS: Não',
			'Restrição no nome: Não',
			'O que procura: 2 quartos em Mangabeira',
			'Perfil no Instagram: Carla (@carla.m)',
			'Por que a Duda chamou a equipe: Quis negociar o valor da entrada',
		])
			expect(texto).toContain(trecho)
	})

	it('cada mensagem com a hora e quem escreveu', async () => {
		const texto = await pdfCom([conversa()])
		const hora = '10/09/2026, 12:00'
		expect(texto).toContain(`${hora} · Você: quero um apê`)
		expect(texto).toContain(`${hora} · Duda (assistente automática): Qual a renda da família?`)
		expect(texto).toContain(`${hora} · Equipe da DW: Oi, sou o corretor`)
	})

	it('o que ninguém respondeu some da linha, e a conversa do WhatsApp diz o número dela', async () => {
		const texto = await pdfCom([
			conversa({
				canal: 'WHATSAPP',
				contato: '83998765432',
				anuncio: null,
				rendaCentavos: null,
				carteiraAssinada: null,
				fgts: null,
				restricaoNoNome: null,
				interesse: null,
			}),
		])
		expect(texto).toContain('WhatsApp da conversa: 83998765432')
		for (const sumiu of [
			'Anúncio',
			'Renda da família',
			'Carteira assinada',
			'FGTS',
			'Restrição no nome',
			'O que procura',
		])
			expect(texto).not.toContain(sumiu)
	})

	it('todo autor, canal e estado tem rótulo (valor novo da API não chega cru ao titular)', () => {
		for (const autor of Object.values(AutorMensagem)) expect(quemEscreveu(autor)).not.toBe(autor)
		for (const canal of Object.values(Canal)) expect(nomeDoCanal(canal)).not.toBe(canal)
		for (const estado of Object.values(EstadoConversa)) expect(situacaoDaConversa(estado)).not.toBe(estado)
		// o desconhecido sai legível, sem quebrar o PDF
		expect(quemEscreveu('ROBO_NOVO')).toBe('Robo novo')
	})

	it('emoji vira [emoji], um por desenho, e o resto que a fonte não desenha continua ?', async () => {
		const texto = await pdfCom([
			conversa({
				mensagens: [
					{ autor: 'PESSOA', texto: 'tenho 👍🏽 e 👨‍👩‍👧 🇧🇷 1️⃣ ❤️', em: DIA },
					// "ã" escrito com o til separado, e uma letra de outro alfabeto
					{ autor: 'PESSOA', texto: 'na\u0303o sei, Ж', em: DIA },
					// © e ™ a fonte desenha: ficam
					{ autor: 'BOT', texto: 'DW© Imóveis™', em: DIA },
				],
			}),
		])
		expect(texto).toContain('Você: tenho [emoji] e [emoji] [emoji] [emoji] [emoji]')
		expect(texto).toContain('Você: não sei, ?')
		expect(texto).toContain('DW© Imóveis™')
	})

	it('uma conversa longa (5 mil mensagens) sai inteira', async () => {
		const longa = Array.from({ length: 5000 }, (_, i) => ({
			autor: i % 2 ? 'BOT' : 'PESSOA',
			texto: `mensagem ${i} ${'palavra '.repeat(25)}`,
			em: DIA,
		}))
		longa.push({ autor: 'PESSOA', texto: 'fim da conversa', em: DIA })
		const texto = await pdfCom([conversa({ mensagens: longa })])
		expect(texto).toContain('Você: fim da conversa')
	}, 30_000)

	it('a nota do fim diz o que fica fora da conversa e como sai o emoji', () => {
		expect(NOTA_DO_QUE_FICA_DE_FORA).toContain('[emoji]')
		expect(NOTA_DO_QUE_FICA_DE_FORA).toContain('o registro técnico de cada mensagem da conversa com a Duda')
	})
})

describe('PdfLibMontadorDaCopia · o documentos.zip', () => {
	const montador = new PdfLibMontadorDaCopia()

	it('abre no fflate com os nomes e os bytes que entraram', async () => {
		const um = new TextEncoder().encode('primeiro documento')
		const dois = new TextEncoder().encode('segundo documento')
		const zip = await bytesDe(
			montador.zip(
				deLista([
					{ nome: '01-RG_CPF-rg.pdf', bytes: um },
					{ nome: '02-FGTS-extrato.pdf', bytes: dois },
				]),
			),
		)
		const aberto = unzipSync(zip)
		expect(Object.keys(aberto)).toEqual(['01-RG_CPF-rg.pdf', '02-FGTS-extrato.pdf'])
		expect(aberto['02-FGTS-extrato.pdf']).toEqual(dois)
	})

	it('sem arquivo nenhum, é um zip vazio válido', async () => {
		expect(unzipSync(await bytesDe(montador.zip(deLista([]))))).toEqual({})
	})

	it('passou do limite, o stream falha com COPIA_GRANDE_DEMAIS', async () => {
		const ruido = crypto.getRandomValues(new Uint8Array(4096))
		const erro = await erroDe(bytesDe(montador.zip(deLista([{ nome: 'a.pdf', bytes: ruido }]), 1000)))
		expect(erro.code).toBe('COPIA_GRANDE_DEMAIS')
	})
})

describe('nomeNoZip', () => {
	it('ordem com dois dígitos, tipo, nome sem acento nem extensão, sempre .pdf', () => {
		expect(nomeNoZip(2, 'RG_CPF', 'Foto da frente (1).JPG')).toBe('03-RG_CPF-Foto-da-frente-1.pdf')
		expect(nomeNoZip(0, 'FGTS', 'extrato de maio.pdf')).toBe('01-FGTS-extrato-de-maio.pdf')
		expect(nomeNoZip(9, 'FGTS', 'ção.png')).toBe('10-FGTS-cao.pdf')
		expect(nomeNoZip(0, 'FGTS', '.pdf')).toBe('01-FGTS-documento.pdf')
	})
})
