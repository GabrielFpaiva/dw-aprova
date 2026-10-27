import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { textoDaFalhaDeLeitura } from './falhas'
import {
	avisoDaRedistribuicao,
	avisoDoProprioPapel,
	CAMINHOS_DO_GERENTE,
	conviteCompleto,
	conviteNestaOrigem,
	destinosDaCarteira,
	destinosDaOrigem,
	exigeDestino,
	FALHA_DOS_CORRETORES,
	mensagemDoErroDaEquipe,
	mensagemDoErroDaLiberacao,
	mensagemDoErroDaRedistribuicao,
	mensagemDoErroDaTrocaDePapel,
	mensagemDoErroDoBloqueio,
	mensagemDoErroDoConvite,
	origemPedeOsCorretores,
	papelDoFiltroNaApi,
	pedeDestino,
	prazoDoPedido,
	quemSegueATrocaDePapel,
	redistribuicaoEmTelaVelha,
	subtituloDaVisaoGeral,
	textoDaTrocaDePapel,
} from './gerente'

describe('hub · prazo do pedido do titular (A15 e visão geral do Gerente)', () => {
	it('pausado, sem prazo, vencido, urgente e folgado', () => {
		expect(prazoDoPedido({ diasRestantes: 2, pausado: true })).toEqual({
			prazo: 'pausado',
			tomDoPrazo: 'pausado',
		})
		expect(prazoDoPedido({ diasRestantes: null, pausado: false })).toEqual({ prazo: '—' })
		expect(prazoDoPedido({ diasRestantes: -1, pausado: false })).toEqual({
			prazo: 'vencido',
			tomDoPrazo: 'urgente',
		})
		expect(prazoDoPedido({ diasRestantes: 0, pausado: false })).toEqual({
			prazo: '0 d',
			tomDoPrazo: 'urgente',
		})
		expect(prazoDoPedido({ diasRestantes: 3, pausado: false })).toEqual({
			prazo: '3 d',
			tomDoPrazo: 'urgente',
		})
		expect(prazoDoPedido({ diasRestantes: 4, pausado: false })).toEqual({ prazo: '4 d' })
	})
})

describe('hub · subtítulo da visão geral do Gerente', () => {
	it('conta o que espera por ele, no singular e no plural', () => {
		expect(subtituloDaVisaoGeral(0)).toBe('Nada espera por você')
		expect(subtituloDaVisaoGeral(1)).toBe('1 pedido espera por você')
		expect(subtituloDaVisaoGeral(6)).toBe('6 pedidos esperam por você')
	})
})

const pessoa = (id: string, nome: string, papel: string, situacao: string, carga: number | null = 0) => ({
	id,
	nome,
	papel,
	situacao,
	carga,
})

describe('hub · destino da carteira ao desativar um corretor (A11)', () => {
	const equipe = [
		pessoa('m', 'Marina Souza', 'CORRETOR', 'ATIVO', 32),
		pessoa('d', 'Diego Barros', 'CORRETOR', 'SOBRECARREGADO', 27),
		pessoa('c', 'Camila Rocha', 'CORRETOR', 'ATIVO', 4),
		pessoa('p', 'Paulo Nunes', 'CORRETOR', 'CONVITE_PENDENTE', 0),
		pessoa('x', 'Xavier Lima', 'CORRETOR', 'DESATIVADO', 0),
		pessoa('r', 'Rodrigo Caldas', 'CORRESPONDENTE', 'ATIVO', 23),
		pessoa('s', 'Sérgio Prado', 'GERENTE', 'ATIVO', null),
		pessoa('t', 'Tânia Dias', 'CORRESPONDENTE', 'ATIVO', 0),
	]

	it('só corretores ativos, sem o próprio, em ordem de nome', () => {
		expect(destinosDaCarteira(equipe, 'm')).toEqual([
			{ valor: 'c', rotulo: 'Camila Rocha' },
			{ valor: 'd', rotulo: 'Diego Barros' },
		])
	})

	it('pede destino a corretor com carteira e a correspondente com processo', () => {
		expect(exigeDestino(equipe[0])).toBe(true)
		expect(exigeDestino(pessoa('z', 'Zé', 'CORRETOR', 'ATIVO', 0))).toBe(false)
		expect(exigeDestino(equipe[6])).toBe(false)
	})
})

/** Task 118 (D-5, C-13): a gerente que carrega carteira se comporta como o corretor com carteira. */
describe('hub · desativar uma gerente com carteira (D03, task 118)', () => {
	const equipe = [
		pessoa('g', 'Sérgio Prado', 'GERENTE', 'ATIVO', 5),
		pessoa('h', 'Helena Dias', 'GERENTE', 'ATIVO', 2),
		pessoa('m', 'Marina Souza', 'CORRETOR', 'ATIVO', 32),
		pessoa('d', 'Diego Barros', 'CORRETOR', 'SOBRECARREGADO', 27),
		pessoa('p', 'Paulo Nunes', 'CORRETOR', 'CONVITE_PENDENTE', 0),
		pessoa('r', 'Rodrigo Caldas', 'CORRESPONDENTE', 'ATIVO', 23),
		pessoa('l', 'Lívia Reis', 'GERENTE', 'ATIVO', null),
	]

	it('os destinos da carteira da gerente são os corretores ativos, nunca outras gerentes, por nome', () => {
		expect(destinosDaCarteira(equipe, 'g')).toEqual([
			{ valor: 'd', rotulo: 'Diego Barros' },
			{ valor: 'm', rotulo: 'Marina Souza' },
		])
	})

	it('pede destino à gerente com clientes na carteira; com carga 0 ou nula, não', () => {
		expect(exigeDestino(equipe[0])).toBe(true)
		expect(exigeDestino(pessoa('z', 'Zélia', 'GERENTE', 'ATIVO', 0))).toBe(false)
		expect(exigeDestino(equipe[6])).toBe(false)
	})

	/** A aba Administradores traz só gerentes: o universo dos destinos da gerente é a leitura dos corretores. */
	it('na aba Administradores (só gerentes na lista), os destinos vêm da leitura dos corretores', () => {
		const daAba = [equipe[0], equipe[1], equipe[6]]
		const corretores = { estado: 'pronta' as const, pessoas: [equipe[2], equipe[3], equipe[4]] }
		expect(destinosDaOrigem(equipe[0], daAba, corretores)).toEqual({
			estado: 'pronto',
			destinos: [
				{ valor: 'd', rotulo: 'Diego Barros' },
				{ valor: 'm', rotulo: 'Marina Souza' },
			],
		})
	})

	it('enquanto a leitura dos corretores carrega ou falha, não há destinos e o estado diz qual', () => {
		const daAba = [equipe[0], equipe[1]]
		expect(destinosDaOrigem(equipe[0], daAba, { estado: 'carregando' })).toEqual({
			estado: 'carregando',
			destinos: [],
		})
		const erro = new Error('rede')
		expect(destinosDaOrigem(equipe[0], daAba, { estado: 'erro', erro })).toEqual({
			estado: 'erro',
			destinos: [],
			erro,
		})
	})

	/** A tela atrás carregou: o diálogo não diz "carregar esta tela" nem oferece "Tentar de novo". */
	it('a falha da leitura dos corretores tem texto de diálogo, não o de tela inteira', () => {
		expect(FALHA_DOS_CORRETORES).toBe('Não foi possível carregar os corretores. Volte e abra de novo.')
		expect(FALHA_DOS_CORRETORES).not.toBe(textoDaFalhaDeLeitura('falha').texto)
	})

	it('só a gerente pede a leitura dos corretores; o corretor e o correspondente seguem pela lista da aba', () => {
		expect(origemPedeOsCorretores(equipe[0])).toBe(true)
		expect(origemPedeOsCorretores(equipe[2])).toBe(false)
		expect(origemPedeOsCorretores(equipe[5])).toBe(false)
		expect(origemPedeOsCorretores(null)).toBe(false)
		expect(destinosDaOrigem(equipe[2], equipe, { estado: 'carregando' })).toEqual({
			estado: 'pronto',
			destinos: [{ valor: 'd', rotulo: 'Diego Barros' }],
		})
	})

	it('a carteira só de leads: a recusa da API abre o diálogo de destino e bloqueia a troca de papel', () => {
		expect(pedeDestino(new ErroDaApi(422, 'CARTEIRA_SEM_DESTINO'))).toBe(true)
		expect(mensagemDoErroDaTrocaDePapel(new ErroDaApi(409, 'CARTEIRA_NAO_VAZIA'), 'Lívia Reis')).toBe(
			'Lívia Reis ainda tem carteira (clientes, negociações ou visitas). Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.',
		)
		expect(mensagemDoErroDaEquipe(new ErroDaApi(422, 'DESTINO_INVALIDO'), 'Marina Souza')).toBe(
			'Marina Souza não é mais corretor ativo. Escolha outro corretor.',
		)
	})
})

/** Anexo B, item 43: o correspondente saía em um clique, com os processos presos à conta inativa. */
describe('hub · destino dos processos ao desativar um correspondente (A11)', () => {
	const equipe = [
		pessoa('r', 'Rodrigo Caldas', 'CORRESPONDENTE', 'ATIVO', 23),
		pessoa('b', 'Beatriz Melo', 'CORRESPONDENTE', 'SOBRECARREGADO', 31),
		pessoa('a', 'André Luz', 'CORRESPONDENTE', 'ATIVO', 0),
		pessoa('i', 'Ivo Reis', 'CORRESPONDENTE', 'DESATIVADO', 0),
		pessoa('m', 'Marina Souza', 'CORRETOR', 'ATIVO', 32),
	]

	it('só correspondentes ativos, sem o próprio, em ordem de nome', () => {
		expect(destinosDaCarteira(equipe, 'r')).toEqual([
			{ valor: 'a', rotulo: 'André Luz' },
			{ valor: 'b', rotulo: 'Beatriz Melo' },
		])
	})

	it('pede destino só a quem tem processo aberto', () => {
		expect(exigeDestino(equipe[0])).toBe(true)
		expect(exigeDestino(equipe[2])).toBe(false)
	})

	it('a recusa e o destino recusado falam de processos e de correspondente', () => {
		expect(mensagemDoErroDaEquipe(new ErroDaApi(422, 'PROCESSOS_SEM_DESTINO'))).toBe(
			'Escolha quem recebe os processos antes de desativar.',
		)
		expect(
			mensagemDoErroDaEquipe(new ErroDaApi(422, 'DESTINO_INVALIDO'), 'Beatriz Melo', 'CORRESPONDENTE'),
		).toBe('Beatriz Melo não é mais correspondente ativo. Escolha outro correspondente.')
		expect(pedeDestino(new ErroDaApi(422, 'PROCESSOS_SEM_DESTINO'))).toBe(true)
	})
})

describe('hub · texto do erro das ações da equipe (A11)', () => {
	it('a carteira sem destino e o destino recusado, com o nome de quem foi escolhido', () => {
		expect(mensagemDoErroDaEquipe(new ErroDaApi(422, 'CARTEIRA_SEM_DESTINO'))).toBe(
			'Escolha quem recebe a carteira antes de desativar.',
		)
		expect(mensagemDoErroDaEquipe(new ErroDaApi(422, 'DESTINO_INVALIDO'), 'Diego Barros')).toBe(
			'Diego Barros não é mais corretor ativo. Escolha outro corretor.',
		)
		expect(mensagemDoErroDaEquipe(new ErroDaApi(422, 'DESTINO_INVALIDO'))).toBe(
			'O corretor escolhido não é mais corretor ativo. Escolha outro corretor.',
		)
	})

	it('o último Gerente, a si mesmo e o erro desconhecido', () => {
		expect(mensagemDoErroDaEquipe(new ErroDaApi(409, 'ULTIMO_GERENTE'))).toBe(
			'Este é o último Gerente ativo. Convide outro Gerente antes de desativá-lo.',
		)
		// Task 59: a API de antes da 0048 diz `ULTIMO_DONO` na janela do deploy.
		expect(mensagemDoErroDaEquipe(new ErroDaApi(409, 'ULTIMO_DONO'))).toBe(
			'Este é o último Gerente ativo. Convide outro Gerente antes de desativá-lo.',
		)
		expect(mensagemDoErroDaEquipe(new ErroDaApi(422, 'NAO_PODE_DESATIVAR_A_SI_MESMO'))).toBe(
			'Você não pode desativar o próprio acesso.',
		)
		expect(mensagemDoErroDaEquipe(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})
})

/**
 * A A11 abre o diálogo de destino pela carga que a tela conhece (os clientes). A API exige destino
 * pela carteira inteira (negociações, interesses e visitas também): quando as duas divergem, a
 * recusa da API é o que abre o diálogo, em vez de um aviso sem saída.
 */
describe('hub · a recusa que pede o destino da carteira (A11)', () => {
	it('CARTEIRA_SEM_DESTINO pede o destino; as outras recusas, não', () => {
		expect(pedeDestino(new ErroDaApi(422, 'CARTEIRA_SEM_DESTINO'))).toBe(true)
		expect(pedeDestino(new ErroDaApi(422, 'DESTINO_INVALIDO'))).toBe(false)
		expect(pedeDestino(new ErroDaApi(409, 'ULTIMO_GERENTE'))).toBe(false)
		expect(pedeDestino(new Error('rede'))).toBe(false)
	})
})

describe('hub · texto da recusa ao decidir uma liberação de acesso (D01)', () => {
	it('cada recusa da API tem o seu texto; o resto é a genérica', () => {
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(409, 'SOLICITACAO_JA_DECIDIDA'))).toBe(
			'Este pedido já foi decidido.',
		)
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(404, 'SOLICITACAO_NAO_ENCONTRADA'))).toBe(
			'Este pedido não existe mais.',
		)
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA'))).toBe(
			'A negociação deste pedido não existe mais.',
		)
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(422, 'MOTIVO_OBRIGATORIO'))).toBe(
			'Escreva o motivo da recusa.',
		)
		expect(mensagemDoErroDaLiberacao(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})

	it('B1: todo 409 fora do mapa diz que o pedido mudou; o 409 do mapa segue o seu texto', () => {
		const mudou = 'Este pedido mudou e não pode mais ser decidido. A lista foi atualizada.'
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(409, 'ESTADO_QUALQUER'))).toBe(mudou)
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(409, null))).toBe(mudou)
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(409, 'SOLICITACAO_JA_DECIDIDA'))).toBe(
			'Este pedido já foi decidido.',
		)
		// a lista só "foi atualizada" quando a releitura voltou; senão manda atualizar a página
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(409, 'ESTADO_QUALQUER'), false)).toBe(
			'Este pedido mudou e não pode mais ser decidido. Atualize a página para ver a situação de agora.',
		)
		expect(mensagemDoErroDaLiberacao(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível concluir. Tente de novo.',
		)
	})
})

describe('hub · convite da equipe (D03)', () => {
	const completo = {
		nome: 'Ana Souza',
		email: 'ana@dwimoveisjp.com.br',
		papel: 'CORRETOR',
	}

	it('só envia com nome, e-mail e perfil', () => {
		expect(conviteCompleto(completo)).toBe(true)
		expect(conviteCompleto({ ...completo, nome: '   ' })).toBe(false)
		expect(conviteCompleto({ ...completo, email: 'ana' })).toBe(false)
		expect(conviteCompleto({ ...completo, papel: '' })).toBe(false)
	})

	/** Alterações de 06/10: o Gerente convida só com nome e e-mail; o resto o corretor informa ao aceitar. */
	it('o corretor se convida só com nome, e-mail e perfil', () => {
		expect(conviteCompleto({ nome: 'Ana Souza', email: 'ana@dwimoveisjp.com.br', papel: 'CORRETOR' })).toBe(
			true,
		)
	})

	it('segue os limites da API: nome até 120, e-mail até 160', () => {
		expect(conviteCompleto({ ...completo, nome: 'a'.repeat(120) })).toBe(true)
		expect(conviteCompleto({ ...completo, nome: 'a'.repeat(121) })).toBe(false)
		const dominio = '@dwimoveisjp.com.br'
		expect(conviteCompleto({ ...completo, email: `${'a'.repeat(160 - dominio.length)}${dominio}` })).toBe(
			true,
		)
		expect(conviteCompleto({ ...completo, email: `${'a'.repeat(161 - dominio.length)}${dominio}` })).toBe(
			false,
		)
	})

	it('diz por que a API recusou o convite', () => {
		expect(mensagemDoErroDoConvite(new ErroDaApi(409, 'EMAIL_JA_CADASTRADO'))).toBe(
			'Este e-mail já é de alguém da equipe.',
		)
		// anexo B, P2 do N6: o convite foi gravado e só o e-mail falhou
		expect(mensagemDoErroDoConvite(new ErroDaApi(502, 'EMAIL_DO_CONVITE_FALHOU'))).toBe(
			'O convite foi criado, mas o e-mail não saiu. Use "Reenviar convite" na linha dele.',
		)
		// anexo B, P2 do N6: a conta existe, mas desativada — convidar não é o caminho
		expect(mensagemDoErroDoConvite(new ErroDaApi(409, 'EMAIL_JA_CADASTRADO', { ativo: 'false' }))).toBe(
			'Este e-mail é de alguém desativado. Reative a pessoa na aba Desativados.',
		)
		expect(mensagemDoErroDoConvite(new ErroDaApi(409, 'EMAIL_JA_CONVIDADO'))).toBe(
			'Este e-mail já tem convite esperando. Use "Reenviar convite" na linha dele.',
		)
		expect(mensagemDoErroDoConvite(new ErroDaApi(409, 'CONVITE_JA_UTILIZADO'))).toBe(
			'Este convite já foi aceito.',
		)
		expect(mensagemDoErroDoConvite(new ErroDaApi(404, 'CONVITE_NAO_ENCONTRADO'))).toBe(
			'Este convite não existe mais.',
		)
		// review da #204: a Vercel publica antes do Render, e a API de antes ainda pede os três no convite. O
		// diálogo já não tem os campos, então "preencha" não teria onde; a API nova chega em minutos.
		expect(mensagemDoErroDoConvite(new ErroDaApi(422, 'DADOS_DO_CORRETOR_OBRIGATORIOS'))).toBe(
			'O convite de corretor está sendo atualizado. Tente de novo em alguns minutos.',
		)
		expect(mensagemDoErroDoConvite(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})
})

/** Anexo B, item 39: a recusa do bloqueio aparecia genérica, ou nem aparecia. */
describe('hub · recusa do bloqueio de unidade (A10)', () => {
	it('mudou de estado, sumiu, sem motivo e o resto', () => {
		expect(mensagemDoErroDoBloqueio(new ErroDaApi(409, 'TRANSICAO_DE_UNIDADE_INVALIDA'))).toBe(
			'A unidade mudou de estado e não está mais disponível. Atualize a página.',
		)
		expect(mensagemDoErroDoBloqueio(new ErroDaApi(404, 'UNIDADE_NAO_ENCONTRADA'))).toBe(
			'Esta unidade não existe mais.',
		)
		expect(mensagemDoErroDoBloqueio(new ErroDaApi(422, 'MOTIVO_DE_BLOQUEIO_OBRIGATORIO'))).toBe(
			'Escreva o motivo do bloqueio.',
		)
		expect(mensagemDoErroDoBloqueio(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})
})

/**
 * Task 59: a Vercel costuma publicar antes de o Render subir a API. A API de antes só tem
 * `/hub/dono/*` e só aceita `papel=DONO` no filtro da A12; a nova serve os dois nomes. Então, neste
 * deploy, o site pede pelo nome antigo — a troca para `/hub/gerente/*` vai na PR que tira os apelidos.
 */
describe('hub · o Gerente pelos nomes que as duas APIs entendem (task 59)', () => {
	it('as leituras do Gerente vão pelo caminho antigo', () => {
		expect(CAMINHOS_DO_GERENTE).toEqual({ visaoGeral: '/hub/dono/visao-geral', leads: '/hub/dono/leads' })
	})

	it('o filtro "Gerente" da A12 vai como DONO; os outros, como estão', () => {
		expect(papelDoFiltroNaApi('GERENTE')).toBe('DONO')
		expect(papelDoFiltroNaApi('CORRETOR')).toBe('CORRETOR')
		expect(papelDoFiltroNaApi(null)).toBeNull()
	})
})

/**
 * 08/10: o link do convite vem da API, montado com a `HUB_URL` do Render. Faltando ela, a API monta com
 * `localhost:3000`; a tela troca a origem pela de onde o Gerente está, e o caminho e a query ficam.
 */
describe('hub · o link do convite na origem do site', () => {
	it('troca a origem e mantém o caminho e a query', () => {
		expect(
			conviteNestaOrigem(
				'http://localhost:3000/dwhub/convite/abc?email=ana%40dw.com&nome=Ana',
				'https://www.dwimoveisjp.com.br',
			),
		).toBe('https://www.dwimoveisjp.com.br/dwhub/convite/abc?email=ana%40dw.com&nome=Ana')
	})
})

/** Task 25 (decisão de 12/10): "Trocar papel" em toda linha ativa da D03. */
describe('hub · trocar o papel de alguém da equipe (D03.6)', () => {
	const pessoa = (papel: string, carga: number | null) => ({ nome: 'Diego Barros', papel, carga })

	it('corretor com carteira e correspondente com processo não trocam: o diálogo diz o que fazer antes', () => {
		expect(quemSegueATrocaDePapel(pessoa('CORRETOR', 27))).toBe(
			'Diego Barros tem 27 clientes na carteira. Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.',
		)
		expect(quemSegueATrocaDePapel(pessoa('CORRETOR', 1))).toBe(
			'Diego Barros tem 1 cliente na carteira. Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.',
		)
		expect(quemSegueATrocaDePapel(pessoa('CORRESPONDENTE', 3))).toBe(
			'Diego Barros tem 3 processos abertos. Passe os processos pelo "Redistribuir" da linha antes de trocar o papel.',
		)
	})

	it('a gerente com carteira não troca, com o texto do corretor (task 118)', () => {
		expect(quemSegueATrocaDePapel(pessoa('GERENTE', 4))).toBe(
			'Diego Barros tem 4 clientes na carteira. Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.',
		)
		expect(quemSegueATrocaDePapel(pessoa('GERENTE', 1))).toBe(
			'Diego Barros tem 1 cliente na carteira. Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.',
		)
		expect(quemSegueATrocaDePapel(pessoa('GERENTE', 0))).toBeNull()
	})

	it('sem carga, e o Gerente sem carteira e o financeiro, trocam', () => {
		expect(quemSegueATrocaDePapel(pessoa('CORRETOR', 0))).toBeNull()
		expect(quemSegueATrocaDePapel(pessoa('CORRESPONDENTE', null))).toBeNull()
		expect(quemSegueATrocaDePapel(pessoa('GERENTE', null))).toBeNull()
		expect(quemSegueATrocaDePapel(pessoa('FINANCEIRO', null))).toBeNull()
	})

	it('o texto diz o papel novo, e nada antes de escolher', () => {
		expect(textoDaTrocaDePapel('Sérgio Prado', 'FINANCEIRO')).toBe(
			'Sérgio Prado passa a usar o Hub como Financeiro já no próximo clique. A troca fica na auditoria.',
		)
		expect(textoDaTrocaDePapel('Sérgio Prado', '')).toBeNull()
	})

	it('as recusas da API viram texto', () => {
		expect(mensagemDoErroDaTrocaDePapel(new ErroDaApi(409, 'ULTIMO_GERENTE'), 'Sérgio Prado')).toBe(
			'A equipe precisa de pelo menos um Gerente. Troque o papel de outra pessoa para Gerente antes.',
		)
		expect(mensagemDoErroDaTrocaDePapel(new ErroDaApi(409, 'CARTEIRA_NAO_VAZIA'), 'Diego Barros')).toBe(
			'Diego Barros ainda tem carteira (clientes, negociações ou visitas). Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.',
		)
		expect(mensagemDoErroDaTrocaDePapel(new ErroDaApi(409, 'PROCESSOS_NAO_VAZIOS'), 'Rodrigo Caldas')).toBe(
			'Rodrigo Caldas ainda tem processos abertos. Passe os processos pelo "Redistribuir" da linha antes de trocar o papel.',
		)
		expect(mensagemDoErroDaTrocaDePapel(new ErroDaApi(404, 'USUARIO_NAO_ENCONTRADO'), 'Diego Barros')).toBe(
			'Diego Barros não está mais na equipe. Recarregue a página.',
		)
		expect(mensagemDoErroDaTrocaDePapel(new Error('rede'), 'Diego Barros')).toBe(
			'Não foi possível concluir. Tente de novo.',
		)
	})

	/** Review da #255: o diálogo velho (outro Gerente trocou antes) recebe `PAPEL_SEM_MUDANCA`. */
	it('o mesmo papel: a tela estava velha, e a lista relida mostra o papel de agora', () => {
		expect(mensagemDoErroDaTrocaDePapel(new ErroDaApi(409, 'PAPEL_SEM_MUDANCA'), 'Diego Barros')).toBe(
			'Diego Barros já está com esse papel: outra pessoa trocou antes. A lista foi atualizada.',
		)
	})

	/** Spec da 25: o Gerente que se rebaixa sai para a raiz do papel novo, com o aviso. */
	it('o aviso de quem trocou o próprio papel', () => {
		expect(avisoDoProprioPapel('CORRETOR')).toBe('Agora você usa o Hub como Corretor.')
		expect(avisoDoProprioPapel('FINANCEIRO')).toBe('Agora você usa o Hub como Financeiro.')
	})
})

/** Task 26 (decisão de 12/10): passar a carteira ou os processos pela linha da equipe (D03.7 e D03.8). */
describe('hub · redistribuir pela linha da equipe', () => {
	it('o aviso diz de quem, para quem e quanto', () => {
		expect(
			avisoDaRedistribuicao({ nome: 'Marina Souza', papel: 'CORRETOR' }, 'Diego Barros', {
				clientes: 32,
				negociacoes: 1,
				interesses: 0,
				visitas: 2,
				leads: 0,
			}),
		).toBe('A carteira de Marina Souza passou para Diego Barros: 32 clientes, 1 negociação e 2 visitas.')
		expect(
			avisoDaRedistribuicao({ nome: 'Marina Souza', papel: 'CORRETOR' }, 'Diego Barros', {
				clientes: 0,
				negociacoes: 0,
				interesses: 0,
				visitas: 0,
				leads: 0,
			}),
		).toBe('A carteira de Marina Souza estava vazia: nada passou para Diego Barros.')
		expect(
			avisoDaRedistribuicao({ nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' }, 'Fernanda Melo', 1),
		).toBe('1 processo de Rodrigo Caldas passou para Fernanda Melo.')
		expect(
			avisoDaRedistribuicao({ nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' }, 'Fernanda Melo', 23),
		).toBe('23 processos de Rodrigo Caldas passaram para Fernanda Melo.')
	})

	it('as recusas da API viram texto', () => {
		const corretora = { nome: 'Marina Souza', papel: 'CORRETOR' }
		const correspondente = { nome: 'Rodrigo Caldas', papel: 'CORRESPONDENTE' }
		expect(
			mensagemDoErroDaRedistribuicao(new ErroDaApi(422, 'DESTINO_INVALIDO'), corretora, 'Diego Barros'),
		).toBe('Diego Barros não é mais corretor ativo. Escolha outro corretor.')
		expect(
			mensagemDoErroDaRedistribuicao(new ErroDaApi(422, 'DESTINO_INVALIDO'), correspondente, 'Fernanda Melo'),
		).toBe('Fernanda Melo não é mais correspondente ativo. Escolha outro correspondente.')
		expect(mensagemDoErroDaRedistribuicao(new ErroDaApi(422, 'ORIGEM_INVALIDA'), corretora)).toBe(
			'Marina Souza não é mais corretor. Recarregue a página.',
		)
		// review da #256: a origem ficou vazia com o diálogo aberto; a D03 relê e fecha (`redistribuicaoEmTelaVelha`)
		expect(mensagemDoErroDaRedistribuicao(new ErroDaApi(409, 'SEM_PROCESSOS_ABERTOS'), correspondente)).toBe(
			'Não há mais o que passar: Rodrigo Caldas não tem processos abertos. A lista foi atualizada.',
		)
		expect(mensagemDoErroDaRedistribuicao(new ErroDaApi(409, 'CARTEIRA_VAZIA'), corretora)).toBe(
			'Não há mais o que passar: a carteira de Marina Souza já está vazia. A lista foi atualizada.',
		)
		for (const codigo of ['SEM_PROCESSOS_ABERTOS', 'CARTEIRA_VAZIA'])
			expect(redistribuicaoEmTelaVelha(new ErroDaApi(409, codigo))).toBe(true)
		expect(redistribuicaoEmTelaVelha(new ErroDaApi(422, 'DESTINO_INVALIDO'))).toBe(false)
		expect(mensagemDoErroDaRedistribuicao(new ErroDaApi(404, 'USUARIO_NAO_ENCONTRADO'), corretora)).toBe(
			'Alguém da transferência não está mais na equipe. Recarregue a página.',
		)
		expect(
			mensagemDoErroDaRedistribuicao(new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO'), correspondente),
		).toBe('Um processo mudou enquanto você escolhia. Tente de novo.')
		expect(mensagemDoErroDaRedistribuicao(new Error('rede'), corretora)).toBe(
			'Não foi possível concluir. Tente de novo.',
		)
	})
})

describe('hub · A16: reativar conta de papel sem uso', () => {
	it('PAPEL_SEM_USO (409) manda avisar o suporte, não o genérico', () => {
		const texto = mensagemDoErroDaEquipe(new ErroDaApi(409, 'PAPEL_SEM_USO'))
		expect(texto).toBe(
			'Esta conta é de um papel que o Hub não usa mais e não pode ser reativada. Avise o suporte técnico.',
		)
	})
})
