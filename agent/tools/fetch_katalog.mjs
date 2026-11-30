// Baut den ETF-Katalog aus den justETF-Themenseiten: node agent/tools/fetch_katalog.mjs  (ca. 6–8 Minuten)
import { buildCatalog, saveCatalog } from "../lib/katalog.mjs";
const cat = await buildCatalog({ delayMs: 2000, log: (m) => console.log(m) });
saveCatalog(new URL("../data/etf-katalog.json", import.meta.url), cat);
console.log(`fertig: ${Object.keys(cat.themen).length} Themen, ${Object.keys(cat.fonds).length} Fonds`);
