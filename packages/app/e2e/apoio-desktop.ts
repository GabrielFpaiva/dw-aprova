import type { Page, Route } from '@playwright/test'
import { PORTAS } from './portas'

/**
 * A API de mentira do desktop (task 106.2): o app roda contra rotas interceptadas no navegador, e o spec não usa o banco
 * nem o servidor da API. Pela config padrão, porém, o webServer semeia o 5437 (`seed-app.ts`) antes de qualquer spec;
 * sem o banco, rode por uma config só com o Vite. Rota registrada vence o servidor de verdade.
 */
const API = `http://localhost:${PORTAS.api}`

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization,content-type',
	'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
}

/** Doze imóveis sem foto: a lista do Explorar passa da altura de uma janela de 900. */
const VITRINE = Array.from({ length: 12 }, (_, i) => ({
	id: `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
	nome: `Residencial ${i + 1}`,
	bairro: 'Manaíra',
	cidade: 'João Pessoa',
	uf: 'PB',
	fotos: [],
	quartos: { de: 2, ate: 3 },
	metragem: { de: 45, ate: 60 },
}))

/**
 * Sem sessão (a abertura) ou com a sessão de um cliente que já pode explorar (`PODE_CONTINUAR` na 13), com a
 * vitrine e os dados do perfil. `estado` troca o da jornada: `RECUSADA` põe na 13 a faixa com o botão "Ver detalhes".
 */
export async function montarApiDoDesktop(
	page: Page,
	{ comSessao, estado = 'PODE_CONTINUAR' }: { comSessao: boolean; estado?: string },
): Promise<void> {
	if (comSessao) await page.addInitScript(() => localStorage.setItem('dw.refresh', 'r1'))
	const json = (route: Route, corpo: unknown, status = 200) =>
		route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(corpo) })

	await page.route(`${API}/**`, async route => {
		const { pathname } = new URL(route.request().url())
		if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		if (pathname === '/clientes/sessao/renovar')
			return json(route, {
				token: 't1',
				expiraEm: '2099-01-01T00:00:00.000Z',
				refreshToken: 'r1',
				refreshExpiraEm: '2099-01-01T00:00:00.000Z',
			})
		if (pathname === '/jornada')
			return json(route, {
				estado,
				telaAtual: '13-explorar',
				tipoRenda: null,
				documentosEnviados: 0,
				documentosExigidos: 0,
			})
		if (pathname === '/vitrine/empreendimentos') return json(route, { empreendimentos: VITRINE })
		if (pathname.startsWith('/empreendimentos/'))
			return json(route, {
				empreendimento: {
					id: decodeURIComponent(pathname.split('/')[2] ?? ''),
					nome: 'Residencial 1',
					endereco: {
						logradouro: 'Rua das Flores',
						numero: '100',
						bairro: 'Manaíra',
						cidade: 'João Pessoa',
						uf: 'PB',
						cep: '58038000',
					},
					descricao: 'Apartamentos de 2 e 3 quartos.',
					caracteristicas: ['Varanda', 'Elevador'],
					galeria: [],
					galeriaChaves: [],
					publicado: true,
					valor: '189000.00',
				},
			})
		if (pathname === '/cliente')
			return json(route, {
				nome: 'Maria da Silva',
				cpfMascarado: '***.456.789-**',
				email: 'maria@example.com',
				telefone: '83999990000',
				renda: { tipo: 'FORMAL', valorMensalCentavos: 350000 },
			})
		return json(route, { error: 'ROTA_SEM_MOCK', pathname }, 404)
	})
}
