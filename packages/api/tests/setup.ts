import 'reflect-metadata'

process.env.NODE_ENV ??= 'test'
process.env.DATABASE_URL ??= 'postgres://postgres:postgres@127.0.0.1:5437/postgres'
process.env.AUTH_JWT_SECRET ??= 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
