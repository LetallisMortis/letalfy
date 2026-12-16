#!/usr/bin/env bash
# Teste local: npx wrangler dev --local --test-scheduled (com .dev.vars de teste) e depois: bash test/smoke.sh
set -u
B=${B:-http://localhost:8787}
UA="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148"
CK=$(mktemp)
post() { curl -s -X POST "$B/api/orders?k=teste-ingest" -H 'content-type: application/json' -d "$1"; echo; }
check() { if [[ "$2" == *"$3"* ]]; then echo "OK   $1"; else echo "FALHOU $1 -> $2"; fi; }

check "sem cookie dá 404" "$(curl -s -o /dev/null -w '%{http_code}' $B/)" 404
check "chave errada dá 404" "$(curl -s -o /dev/null -w '%{http_code}' "$B/entrar?k=x")" 404
check "entrar" "$(curl -s -c $CK -o /dev/null -w '%{http_code}' "$B/entrar?k=teste-painel")" 302
check "script t.js" "$(curl -s $B/t.js | head -c 40)" "function"

AD="Criativo%201%7C120200000002001"; CAMP="TESTE%201%7C120200000009001"; SET="Conjunto%20A%7C120200000001001"
check "visita do anúncio" "$(curl -s -o /dev/null -w '%{http_code}' -A "$UA" -X POST $B/api/ev \
  -d "{\"n\":\"PageView\",\"eid\":\"pv_1\",\"vid\":\"visitorAAA111\",\"u\":\"https://loja.test/?utm_source=FB&utm_campaign=$CAMP&utm_medium=$SET&utm_content=$AD&fbclid=ABCfbclid\",\"r\":\"https://l.instagram.com/\",\"fbp\":\"fb.1.1.999\",\"fbc\":\"fb.1.1700000000.ABCfbclid\"}")" 204
check "robô fica fora" "$(curl -s -o /dev/null -w '%{http_code}' -A "facebookexternalhit/1.1" -X POST $B/api/ev -d '{"n":"PageView","eid":"pv_2","vid":"visitorBOT222","u":"https://loja.test/"}')" 204

ORD='{"orderId":"bm_1","platform":"BellaMaison","paymentMethod":"pix","status":"%s","createdAt":"2026-12-15 20:00:00","customer":{"name":"Ana","email":"Ana@x.com","phone":"(11) 99999-0000","document":"12345678900"},"products":[{"id":"kit-queen-cereja","name":"Kit Cobre Leito Queen","quantity":1,"priceInCents":5789},{"id":"bump-fronhas","name":"Fronhas","quantity":1,"priceInCents":1890}],"trackingParameters":{},"commission":{"totalPriceInCents":7679,"gatewayFeeInCents":%s,"userCommissionInCents":%s},"fbc":"fb.1.1700000000.ABCfbclid"}'
check "pedido sem UTM recuperado pela visita" "$(post "$(printf "$ORD" waiting_payment 0 7679)")" '"attribution":"visit"'
check "aviso repetido ignorado" "$(post "$(printf "$ORD" waiting_payment 0 7679)")" duplicate
check "pedido pago mantém a origem da visita" "$(post "$(printf "$ORD" paid 300 7379)")" '"status":"approved","attribution":"visit"'
check "pendente atrasado não desfaz pago" "$(post "$(printf "$ORD" waiting_payment 1 7678)")" older_status
check "upsell herda origem pelo e-mail" "$(post '{"orderId":"bm_up1","platform":"BellaMaison","paymentMethod":"pix","status":"paid","createdAt":"2026-12-15 20:05:00","customer":{"email":"ana@x.com"},"products":[{"id":"upsell-travesseiros","name":"4 travesseiros + 4 fronhas","quantity":1,"priceInCents":3990}],"trackingParameters":{},"commission":{"totalPriceInCents":3990}}')" '"attribution":"inherited"'
check "webhook com chave errada dá 404" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/api/orders?k=nope" -d '{}')" 404
check "cron" "$(curl -s -o /dev/null -w '%{http_code}' "$B/__scheduled?cron=*/15+*+*+*+*")" 200
sleep 2
check "oferta criada sozinha pela loja" "$(curl -s -b $CK $B/ofertas)" "BellaMaison"
check "principal detectado" "$(curl -s -b $CK $B/ofertas | tr -d '\n' | grep -o 'Kit Cobre Leito Queen</b><br><span class="rtag r-[a-z]*' | head -1)" "r-main"
check "order bump detectado" "$(curl -s -b $CK $B/ofertas | tr -d '\n' | grep -o 'Fronhas</b><br><span class="rtag r-[a-z]*' | head -1)" "r-bump"
check "upsell detectado (pedido separado)" "$(curl -s -b $CK $B/ofertas | tr -d '\n' | grep -o '4 travesseiros + 4 fronhas</b><br><span class="rtag r-[a-z]*' | head -1)" "r-upsell"
check "aba Vendas" "$(curl -s -b $CK "$B/vendas?p=tudo")" "pedido de upsell"
check "aba Público" "$(curl -s -o /dev/null -w '%{http_code}' -b $CK "$B/publico?p=30d")" 200
check "aba Criativos (hook e body)" "$(curl -s -b $CK "$B/criativos?p=30d")" "Criativos"
check "aba Otimizar" "$(curl -s -o /dev/null -w '%{http_code}' -b $CK $B/otimizar)" 200
check "taxas salvas" "$(curl -s -b $CK -o /dev/null -w '%{http_code}' -H "Origin: $B" -X POST $B/taxas --data-urlencode "tax_pct=6" --data-urlencode "gw_pct=3,99" --data-urlencode "gw_fixed=1,00")" 303
check "aba Geral" "$(curl -s -b $CK "$B/?p=7d")" "Funil de conversão"
for a in trafego criativos financeiro tracking testes config; do check "aba $a" "$(curl -s -o /dev/null -w '%{http_code}' -b $CK $B/$a)" 200; done
check "troca parcial" "$(curl -s -b $CK -H 'x-partial: 1' $B/trafego | head -1)" "Tráfego · Letalfy"

# Pixel e credencial (estilo Utmify)
check "cadastrar pixel" "$(curl -s -b $CK -o /dev/null -w '%{http_code}' -H "Origin: $B" -X POST $B/pixels \
  --data-urlencode "name=Cobre" --data-urlencode "pixel_id=1559361762633748" --data-urlencode "token=EAAtestetokenqualquer1234567890" \
  --data-urlencode "ic_mode=auto" --data-urlencode "checkout_urls=/checkout" --data-urlencode "purchase_mode=approved" \
  --data-urlencode "value_mode=gross" --data-urlencode "send_ip=1" --data-urlencode "enabled=1")" 303
PXID=$(curl -s -b $CK "$B/config?aba=pixels" | grep -o '/p/[a-f0-9]\{16\}\.js' | head -1)
check "script do pixel" "$(curl -s "$B$PXID" | head -c 60)" "__lfcfg"
check "token não vai para a página" "$(curl -s "$B$PXID" | grep -c EAAtestetoken)" 0
TOK=$(curl -s -b $CK -H "Origin: $B" -X POST $B/tokens --data-urlencode "name=Lovable" | grep -o 'lf_[a-f0-9]\{40\}' | head -1)
check "credencial criada" "$TOK" "lf_"
NOW=$(date -u +"%Y-%m-%d %H:%M:%S")
ORD2='{"orderId":"bm_px1","platform":"BellaMaison","paymentMethod":"pix","status":"paid","createdAt":"'$NOW'","approvedDate":"'$NOW'","customer":{"name":"Joana Lima","email":"j@x.com","phone":"11988887777","ip":"200.1.2.3"},"products":[{"id":"kit-1","name":"Kit Cobre Leito","quantity":1,"priceInCents":9990}],"trackingParameters":{"utm_content":"Ad|120200000002001"},"commission":{"totalPriceInCents":9990}}'
check "webhook igual Utmify com x-api-token" "$(curl -s -X POST $B/api-credentials/orders -H "x-api-token: $TOK" -H 'content-type: application/json' -d "$ORD2")" '"status":"approved"'
check "token errado dá 404" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $B/api-credentials/orders -H "x-api-token: lf_errado" -d "$ORD2")" 404
OLD='{"orderId":"bm_old1","platform":"BellaMaison","paymentMethod":"pix","status":"paid","createdAt":"2026-11-25 12:00:00","approvedDate":"2026-11-25 12:05:00","backfill":true,"customer":{"email":"o@x.com"},"products":[{"id":"kit-1","name":"Kit Cobre Leito","quantity":1,"priceInCents":8990}],"trackingParameters":{},"commission":{"totalPriceInCents":8990}}'
check "histórico entra" "$(curl -s -X POST $B/api-credentials/orders -H "x-api-token: $TOK" -H 'content-type: application/json' -d "$OLD")" '"status":"approved"'
sleep 1
check "Purchase só da venda nova" "$(curl -s -b $CK "$B/config?aba=pixels" | grep -o 'Purchase 7d</span><br><b>[0-9]*' | head -1)" "<b>1"
rm -f "$CK"
