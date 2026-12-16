// Manda os pedidos de teste para a API do painel, em ordem: node test/post_orders.mjs /tmp/orders.json http://127.0.0.1:8787
import { readFileSync } from "node:fs";
const [file, base = "http://127.0.0.1:8787"] = process.argv.slice(2);
const orders = JSON.parse(readFileSync(file, "utf8")).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
let ok = 0, fail = 0;
for (const o of orders) {
  const r = await fetch(`${base}/api-credentials/orders`, { method: "POST", headers: { "content-type": "application/json", "x-api-token": "teste-ingest" }, body: JSON.stringify(o) });
  if (r.ok) ok++; else { fail++; if (fail < 4) console.error(r.status, await r.text()); }
}
console.log(`ok ${ok} · erro ${fail}`);
