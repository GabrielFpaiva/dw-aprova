import 'reflect-metadata'

process.env.NODE_ENV ??= 'test'
process.env.DATABASE_URL ??= 'postgres://dwaprova:dwaprova@localhost:5437/dwaprova'
process.env.BETTER_AUTH_SECRET ??= 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
process.env.BETTER_AUTH_URL ??= 'http://localhost:3333'
