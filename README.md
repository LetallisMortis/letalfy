# Letalfy

Painel próprio de vendas e anúncios do Meta. Cloudflare Worker + D1 (plano grátis).

## Fase 1 — coleta (pronta)
- `POST /api/orders?k=INGEST_KEY` — pedidos no **mesmo formato JSON da API da Utmify** (campos extras opcionais: `fbc`, `fbp`, `visitorId`, `kind: "upsell"`, `products[].role`). Ignora aviso repetido; um aviso atrasado não desfaz um pedido pago; nome e telefone só ficam em pedido não pago e somem em 7 dias; CPF não é guardado.
- Origem da venda: direto pela UTM → herdado de um pedido do mesmo e-mail (upsell) → recuperado pela visita (fbclid/fbp/visitorId) → sem origem.
- `GET /t.js` — script da página. `POST /api/ev` — eventos (visitas, jornada, API de Conversões), com filtro de robôs (rede do Meta, user agent de robô, rajada de visitas novas no mesmo anúncio).
- Cron a cada 15 min: cotação do dólar (Yahoo → PTAX → AwesomeAPI), Meta (insights por anúncio por dia + nomes, status, orçamento, miniatura) e limpeza.
- `/entrar?k=PANEL_KEY` vira cookie de 1 ano; sem ele tudo responde 404.

## Publicar (uma vez)
1. Cloudflare → Workers & Pages → Create → **Import a repository** → `letalfy`.
   - Deploy command: `npm run deploy`
2. Worker → Settings → Variables and Secrets → adicionar como **Secret**:
   - `PANEL_KEY` — chave longa para entrar no painel
   - `INGEST_KEY` — chave longa dos webhooks
   - `META_TOKEN` — token do Meta (`ads_read`, `ads_management`)
   - `CAPI_TOKENS` — `{"<id do pixel>":"<token da API de Conversões>"}` (só se o script for mandar eventos ao Meta)
3. Abrir `https://letalfy.<sua-conta>.workers.dev/entrar?k=<PANEL_KEY>`.

## Script na página
```html
<script src="https://letalfy.<sua-conta>.workers.dev/t.js" data-px="ID_DO_PIXEL" data-pixel="1" data-capi="1" data-checkout="pay.kiwify.com.br,checkout" async></script>
```
- `data-pixel="1"` dispara o Pixel no navegador com `external_id`; `data-capi="1"` repassa o mesmo evento (mesmo `event_id`) à API de Conversões.
- Em página que **já** manda Pixel/CAPI (ex.: site do cobre-leito), use `data-pixel="0" data-capi="0"`: só registra visitas e jornada.
- `?preview=1` na URL desliga tudo.

## Testar localmente
```
printf 'PANEL_KEY=teste-painel\nINGEST_KEY=teste-ingest\nMETA_MOCK=1\nCAPI_TOKENS={}\n' > .dev.vars
npx wrangler d1 migrations apply letalfy --local
npm run dev        # em outro terminal: npm test
```
