// Endpoint Serverless Seguro — Estándar Grow Studio
// Permite consultar atleta, verificar evidencias y obtener ranking público sin exponer el CSV privado.

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(200).end();

    const SPREADSHEET_ID = "1vg9nwhkFxwN4qVzjkfmXTrIVoHVYxeMH3-PXjqzeWao";
    const CSV_BASE = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&headers=1&`;

    const accion = req.query.accion || (req.body && req.body.accion) || 'consultar';
    const edicion = req.query.edicion || (req.body && req.body.edicion) || '';
    const ciRaw = req.query.ci || (req.body && req.body.ci) || '';
    const telRaw = req.query.tel || (req.body && req.body.tel) || '';

    const ci = String(ciRaw).replace(/\D/g, '').trim();
    const telFiltro = String(telRaw).replace(/\D/g, '').trim();

    const parseCsvLine = (line) => line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(c => c.replace(/^"|"$/g, '').trim());

    try {
        // =========================================================================
        // ACCIÓN 1: OBTENER RANKING PÚBLICO DE EVIDENCIAS (1ra, 2da, 3ra o 4ta Edición)
        // =========================================================================
        if (accion === 'ranking_evidencias') {
            // Caso A: 1ra o 2da Edición (Pestañas 'Ranking' y '2E Ranking')
            if (edicion === '1ra' || edicion === '2da') {
                const gidRank = (edicion === '1ra') ? '1297920374' : '316140127';
                const carreraLabel = (edicion === '1ra') ? '1ra Edición 5K' : '2da Edición 5K';
                const urlExport = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${gidRank}&t=${Date.now()}`;
                const urlGviz = `${CSV_BASE}gid=${gidRank}&t=${Date.now()}`;

                let resp = await fetch(urlExport, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                if (!resp.ok) {
                    resp = await fetch(urlGviz);
                }
                if (!resp.ok) {
                    return res.status(502).json({ error: 'No se pudo conectar con la hoja de ranking histórico' });
                }

                const csvText = await resp.text();
                const filas = csvText.split(/\r?\n/).filter(f => f.trim().length > 0);
                if (filas.length <= 1) {
                    return res.status(200).json({ ranking: [] });
                }

                const headers = parseCsvLine(filas[0]).map(h => h.toLowerCase());
                let idxDorsal = 0, idxNombre = 1, idxGenero = 2, idxTiempo = 3;
                headers.forEach((t, idx) => {
                    if (t.includes('dorsal') || t.includes('numero')) idxDorsal = idx;
                    if (t.includes('nombre') || t.includes('corredor')) idxNombre = idx;
                    if (t.includes('genero') || t.includes('sexo') || t.includes('cat')) idxGenero = idx;
                    if (t.includes('tiempo') || t.includes('crono')) idxTiempo = idx;
                });

                let lista = [];
                const dorsalesEnLista = new Set();

                for (let i = 1; i < filas.length; i++) {
                    const cols = parseCsvLine(filas[i]);
                    let dRaw = cols[idxDorsal] ? cols[idxDorsal].replace(/\D/g, '') : '';
                    if (!dRaw || dRaw.length > 3) continue;
                    const dPad = dRaw.padStart(3, '0');
                    const nombre = cols[idxNombre] || 'Corredor';
                    const genero = cols[idxGenero] || 'M';
                    const tiempoRaw = cols[idxTiempo] || '';
                    const tiempo = (!tiempoRaw || tiempoRaw.toLowerCase() === 'pendiente') ? 'Pendiente' : tiempoRaw;

                    dorsalesEnLista.add(dPad);
                    lista.push({
                        dorsal: dPad,
                        nombre: nombre,
                        genero: genero.toUpperCase().startsWith('F') ? 'FEMENINO' : 'MASCULINO',
                        carrera: carreraLabel,
                        tiempo: tiempo,
                        estatus: 'Aprobado'
                    });
                }

                // También verificar si hay evidencias de 1ra o 2da alojadas temporalmente en Evidencias_3ra
                try {
                    const respEv = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=453355916&t=${Date.now()}`);
                    if (respEv.ok) {
                        const csvEv = await respEv.text();
                        const filasEv = csvEv.split(/\r?\n/).filter(f => f.trim().length > 0);
                        for (let j = 1; j < filasEv.length; j++) {
                            const colsEv = parseCsvLine(filasEv[j]);
                            const edFila = (colsEv[1] || '').trim().toLowerCase();
                            if (edFila === edicion.toLowerCase()) {
                                const dEvRaw = colsEv[3] ? colsEv[3].replace(/\D/g, '') : '';
                                if (!dEvRaw) continue;
                                const dEvPad = dEvRaw.padStart(3, '0');
                                if (!dorsalesEnLista.has(dEvPad)) {
                                    dorsalesEnLista.add(dEvPad);
                                    lista.push({
                                        dorsal: dEvPad,
                                        nombre: colsEv[4] || 'Corredor',
                                        genero: (colsEv[5] || 'M').toUpperCase().startsWith('F') ? 'FEMENINO' : 'MASCULINO',
                                        carrera: carreraLabel,
                                        tiempo: colsEv[6] || 'Pendiente',
                                        estatus: 'Aprobado'
                                    });
                                }
                            }
                        }
                    }
                } catch (e) {}

                return res.status(200).json({ ranking: lista });
            }

            // Caso B: 3ra, 4ta o 10K Edición (Evidencias en Vivo)
            const es10K = (edicion.toLowerCase() === '10k');
            const es4ta = (edicion.toLowerCase() === '4ta');
            const gidEv = es4ta ? '449902333' : '453355916';
            const carreraLabel = es10K ? 'Edición Especial 10K' : (es4ta ? '4ta Edición 5K' : '3ra Edición 5K');
            const sheetName = es10K ? 'Evidencias_10k' : (es4ta ? 'Evidencias_4ta' : 'Evidencias_3ra');
            let resp;
            if (es10K) {
                resp = await fetch(`${CSV_BASE}sheet=${encodeURIComponent(sheetName)}&t=${Date.now()}`);
                if (!resp.ok) {
                    // Fallback a Evidencias_3ra donde Apps Script pudo registrar evidencias con columna Edición = '10k'
                    resp = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=453355916&t=${Date.now()}`, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                }
            } else {
                resp = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${gidEv}&t=${Date.now()}`, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                if (!resp.ok) {
                    resp = await fetch(`${CSV_BASE}sheet=${encodeURIComponent(sheetName)}&t=${Date.now()}`);
                }
            }
            if (!resp.ok) {
                return res.status(502).json({ error: 'No se pudo conectar con la hoja de evidencias' });
            }

            const csvText = await resp.text();
            const filas = csvText.split(/\r?\n/).filter(f => f.trim().length > 0);
            
            if (filas.length <= 1) {
                return res.status(200).json({ ranking: [] });
            }

            const headers = parseCsvLine(filas[0]).map(h => h.toLowerCase());

            const idxEdicion = headers.findIndex(h => h.includes('edicion'));
            const idxDorsal = headers.findIndex(h => h.includes('dorsal'));
            const idxNombre = headers.findIndex(h => h.includes('nombre'));
            const idxGenero = headers.findIndex(h => h.includes('genero') || h.includes('sexo'));
            const idxTiempo = headers.findIndex(h => h.includes('tiempo'));
            const idxEstatus = headers.findIndex(h => h.includes('estatus') || h.includes('estado'));

            let lista = [];

            for (let i = 1; i < filas.length; i++) {
                const cols = parseCsvLine(filas[i]);
                const edFila = (idxEdicion !== -1 ? cols[idxEdicion] : cols[1] || '').trim().toLowerCase();
                if (es10K) {
                    if (edFila !== '10k') continue;
                } else if (es4ta) {
                    if (edFila && edFila !== '4ta') continue;
                } else {
                    // Si se consulta 3ra edición, ignorar registros conmemorativos de otras ediciones
                    if (edFila === '1ra' || edFila === '2da' || edFila === '4ta' || edFila === '10k') {
                        continue;
                    }
                }

                const dorsal = (idxDorsal !== -1 ? cols[idxDorsal] : cols[3]) || 'S/N';
                let nombre = (idxNombre !== -1 ? cols[idxNombre] : cols[4]) || 'Corredor';
                const genero = (idxGenero !== -1 ? cols[idxGenero] : cols[5]) || '-';
                const tiempo = (idxTiempo !== -1 ? cols[idxTiempo] : cols[6]) || 'Pendiente';
                
                // Si la columna estatus viene vacía o no existe, es 'Pendiente' (NO 'Aprobado')
                const rawEstatus = (idxEstatus !== -1 ? cols[idxEstatus] : cols[8]);
                const estatus = (rawEstatus && rawEstatus.trim().length > 0) ? rawEstatus.trim() : 'Pendiente';

                const dPad = String(dorsal).replace(/\D/g, '').padStart(3, '0');
                if ((!es10K && dPad === '070') || nombre.toUpperCase().includes('CARLOS ANTONIO NATER')) {
                    nombre = 'CARLOS ANTONIO NATERA CANELO';
                }

                lista.push({
                    dorsal: dPad,
                    nombre: nombre,
                    genero: genero.toUpperCase().startsWith('F') ? 'FEMENINO' : 'MASCULINO',
                    carrera: carreraLabel,
                    tiempo: tiempo,
                    estatus: estatus
                });
            }

            return res.status(200).json({ ranking: lista });
        }

        // =========================================================================
        // ACCIÓN 2: VERIFICAR SI CÉDULA O DORSAL YA TIENE EVIDENCIA EN ESA EDICIÓN
        // =========================================================================
        if (accion === 'verificar_evidencia') {
            const dorsalParam = (req.query.dorsal || '').toString().trim().replace(/\D/g, '');
            const dorsalPad = dorsalParam ? dorsalParam.padStart(3, '0') : '';
            const ciClean = (ci || '').toString().trim().replace(/\D/g, '');

            if (!ciClean && !dorsalPad) {
                return res.status(400).json({ error: 'Cédula o dorsal requerido' });
            }

            // Si es 1ra o 2da Edición: Buscar primero en el Ranking Oficial de 1ra/2da y en Evidencias Conmemorativas
            if (edicion === '1ra' || edicion === '2da') {
                let dorsalResuelto = (dorsalParam && dorsalParam.length <= 3) ? dorsalPad : '';

                // Si el usuario buscó por Cédula (5 o más dígitos), resolver qué Dorsal tiene en esa edición o Tienda
                if (ciClean && ciClean.length >= 5) {
                    const gidsBusqueda = (edicion === '1ra')
                        ? ['0', '2019500245', '1584884677']
                        : ['368824798', '2019500245', '1584884677'];

                    for (const g of gidsBusqueda) {
                        if (dorsalResuelto) break;
                        try {
                            const rSheet = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${g}&t=${Date.now()}`, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                            if (rSheet.ok) {
                                const tSheet = await rSheet.text();
                                const fSheet = tSheet.split(/\r?\n/).filter(f => f.trim().length > 0);
                                if (fSheet.length > 1) {
                                    const hS = parseCsvLine(fSheet[0]).map(h => h.toLowerCase());
                                    const idxC = hS.findIndex(h => h.includes('cedula') || h.includes('ci'));
                                    const idxD = hS.findIndex(h => h.includes('dorsal')) !== -1 ? hS.findIndex(h => h.includes('dorsal')) : 0;
                                    for (let k = 1; k < fSheet.length; k++) {
                                        const cS = parseCsvLine(fSheet[k]);
                                        const cVal = (idxC !== -1 && cS[idxC]) ? cS[idxC].replace(/\D/g, '').trim() : '';
                                        if (cVal === ciClean) {
                                            const dVal = cS[idxD] ? cS[idxD].replace(/\D/g, '').trim() : '';
                                            if (dVal) {
                                                dorsalResuelto = dVal.padStart(3, '0');
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        } catch (e) {}
                    }
                }

                // 1) Buscar en el Ranking Oficial de 1ra ('Ranking') o 2da Edición ('2E Ranking')
                const gidRank = (edicion === '1ra') ? '1297920374' : '316140127';
                try {
                    let respRank = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${gidRank}&t=${Date.now()}`, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                    if (!respRank.ok) {
                        respRank = await fetch(`${CSV_BASE}gid=${gidRank}&t=${Date.now()}`);
                    }
                    if (respRank.ok) {
                        const csvRank = await respRank.text();
                        const filasRank = csvRank.split(/\r?\n/).filter(f => f.trim().length > 0);
                        for (let i = 1; i < filasRank.length; i++) {
                            const cols = parseCsvLine(filasRank[i]);
                            const fDorsal = cols[0] ? cols[0].replace(/\D/g, '').padStart(3, '0') : '';
                            const fTiempo = (cols[3] || '').trim();
                            // Solo considerar que ya subió si tiene un tiempo registrado (no vacío ni 'Pendiente')
                            const tieneTiempoValido = fTiempo !== '' && fTiempo.toLowerCase() !== 'pendiente';
                            if (dorsalResuelto && fDorsal === dorsalResuelto && tieneTiempoValido) {
                                return res.status(200).json({
                                    yaSubio: true,
                                    registro: {
                                        dorsal: fDorsal,
                                        nombre: cols[1] || 'Atleta',
                                        tiempo: fTiempo,
                                        fecha: edicion === '1ra' ? 'Marzo, 2026' : 'Junio, 2026',
                                        estatus: 'Aprobado'
                                    }
                                });
                            }
                        }
                    }
                } catch (e) {}

                // 2) Buscar si subió evidencia conmemorativa rezagada en Evidencias_3ra con etiqueta 1ra/2da
                try {
                    const respEv = await fetch(`${CSV_BASE}sheet=Evidencias_3ra&t=${Date.now()}`);
                    if (respEv.ok) {
                        const csvEv = await respEv.text();
                        const filasEv = csvEv.split(/\r?\n/).filter(f => f.trim().length > 0);
                        for (let i = 1; i < filasEv.length; i++) {
                            const cols = parseCsvLine(filasEv[i]);
                            const edFila = (cols[1] || '').trim().toLowerCase();
                            if (edFila !== edicion.toLowerCase()) continue;

                            const filaCI = cols[2] ? cols[2].replace(/\D/g, '').trim() : '';
                            const filaDorsal = cols[3] ? cols[3].replace(/\D/g, '').padStart(3, '0') : '';
                            if ((ciClean && filaCI === ciClean) || (dorsalResuelto && filaDorsal === dorsalResuelto)) {
                                const rawSt = (cols[8] || '').toString().trim();
                                return res.status(200).json({
                                    yaSubio: true,
                                    registro: {
                                        dorsal: filaDorsal || cols[3] || '',
                                        nombre: cols[4] || '',
                                        tiempo: cols[6] || '',
                                        fecha: cols[0] || '',
                                        estatus: rawSt ? rawSt : 'Aprobado'
                                    }
                                });
                            }
                        }
                    }
                } catch (e) {}

                return res.status(200).json({ yaSubio: false, registro: null });
            }

            const es10K = (edicion.toLowerCase() === '10k');
            const es4ta = (edicion.toLowerCase() === '4ta');
            const sheetName = es10K ? 'Evidencias_10k' : (es4ta ? 'Evidencias_4ta' : 'Evidencias_3ra');
            let url = `${CSV_BASE}sheet=${encodeURIComponent(sheetName)}&t=${Date.now()}`;
            
            let resp = await fetch(url);
            if (!resp.ok && es10K) {
                url = `${CSV_BASE}sheet=Evidencias_3ra&t=${Date.now()}`;
                resp = await fetch(url);
            }
            if (!resp.ok) {
                return res.status(502).json({ error: 'No se pudo consultar evidencias' });
            }

            const csvText = await resp.text();
            const filas = csvText.split(/\r?\n/).filter(f => f.trim().length > 0);
            
            let yaSubio = false;
            let registroPrevio = null;

            for (let i = 1; i < filas.length; i++) {
                const cols = parseCsvLine(filas[i]);
                const edFila = (cols[1] || '').trim().toLowerCase();
                if (es10K && edFila !== '10k') continue;
                if (!es10K && edicion === '3ra' && (edFila === '1ra' || edFila === '2da' || edFila === '10k')) continue;

                const filaCI = cols[2] ? cols[2].replace(/\D/g, '').trim() : '';
                const filaDorsal = cols[3] ? cols[3].replace(/\D/g, '').padStart(3, '0') : '';

                const coincideCI = ciClean && (filaCI === ciClean);
                const coincideDorsal = dorsalPad && (filaDorsal === dorsalPad);

                if (coincideCI || coincideDorsal) {
                    yaSubio = true;
                    const rawSt = (cols[8] || '').toString().trim();
                    registroPrevio = {
                        dorsal: filaDorsal || cols[3] || '',
                        nombre: cols[4] || '',
                        tiempo: cols[6] || '',
                        fecha: cols[0] || '',
                        estatus: rawSt ? rawSt : 'Pendiente'
                    };
                    break;
                }
            }

            return res.status(200).json({
                yaSubio: yaSubio,
                registro: registroPrevio
            });
        }

        // =========================================================================
        // =========================================================================
        // ACCIÓN 3: CONSULTA GENERAL DE ATLETA (INSCRIPCIONES / DORSAL / SALDO)
        // Soporta 3ra Edición 5K (gid 1584884677), 4ta Edición 5K (gid 95585629) e Inscripciones 10K (gid 244601533)
        // =========================================================================
        const parseCsv = (line) => line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(c => c.replace(/^"|"$/g, '').trim());

        const GOOGLE_CSV_URL_10K = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=244601533`;
        const GOOGLE_CSV_URL_10K_GVIZ = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&headers=1&gid=244601533`;
        const GOOGLE_CSV_URL_3RA = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&headers=1&gid=1584884677`;
        const GOOGLE_CSV_URL_4TA = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&headers=1&gid=95585629`;
        const GOOGLE_CSV_URL_ABONOS_10K = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=1083923837`;
        const GOOGLE_CSV_URL_TIENDA = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=2019500245`;

        // =========================================================================
        // ACCIÓN: VERIFICAR STOCK EN TIENDA EN TIEMPO REAL (TRIPLE CANDADO)
        // =========================================================================
        if (accion === 'stock_tienda') {
            try {
                let respTienda = await fetch(GOOGLE_CSV_URL_TIENDA + "&t=" + Date.now(), { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                if (!respTienda.ok) {
                    respTienda = await fetch(`${CSV_BASE}gid=2019500245&t=${Date.now()}`);
                }
                if (respTienda.ok) {
                    const text = await respTienda.text();
                    const filas = text.split(/\r?\n/).filter(f => f.trim().length > 0);
                    if (filas.length > 1) {
                        const headers = parseCsvLine(filas[0]).map(h => h.toLowerCase());
                        let idxM1 = -1;
                        let idxM2 = -1;
                        headers.forEach((h, i) => {
                            if (h === 'm1' || h.includes('m1')) idxM1 = i;
                            if (h === 'm2' || h.includes('m2')) idxM2 = i;
                        });

                        let totalM1 = 0;
                        let totalM2 = 0;
                        for (let i = 1; i < filas.length; i++) {
                            const cols = parseCsvLine(filas[i]);
                            if (idxM1 !== -1 && cols[idxM1]) {
                                const cant = parseInt(cols[idxM1], 10);
                                if (!isNaN(cant)) totalM1 += cant;
                            }
                            if (idxM2 !== -1 && cols[idxM2]) {
                                const cant = parseInt(cols[idxM2], 10);
                                if (!isNaN(cant)) totalM2 += cant;
                            }
                        }

                        // Límite estricto para Medalla 1ra Edición: 6 vendidas. Cerrada permanentemente (SOLD OUT)
                        const MAX_M1 = 6;
                        const dispM1 = 0;

                        return res.status(200).json({
                            m1: {
                                totalVendidas: totalM1,
                                maxStock: MAX_M1,
                                stockDisponible: 0,
                                agotado: true
                            },
                            m2: {
                                totalVendidas: totalM2,
                                agotado: true
                            }
                        });
                    }
                }
            } catch (e) {
                console.error("Error verificando stock tienda:", e);
            }
            return res.status(200).json({
                m1: { totalVendidas: 6, maxStock: 6, stockDisponible: 0, agotado: true },
                m2: { totalVendidas: 6, agotado: true }
            });
        }

        if (accion === 'total_dorsales') {
            try {
                let resp10k = await fetch(GOOGLE_CSV_URL_10K + "&t=" + Date.now(), { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                if (!resp10k.ok) {
                    resp10k = await fetch(GOOGLE_CSV_URL_10K_GVIZ + "&t=" + Date.now());
                }
                if (resp10k.ok) {
                    const text = await resp10k.text();
                    const total = text.split(/\r?\n/).filter(f => f.trim().length > 0).length - 1;
                    return res.status(200).json({ total: Math.max(0, total) });
                }
            } catch (e) {}
            return res.status(200).json({ total: 48 });
        }

        // ACCIÓN: ÚLTIMOS 10 INSCRITOS REALES 10K (SOLO PRIMER NOMBRE + INICIAL + CIUDAD/ESTADO — ANTI-SCRAPING)
        if (accion === 'ultimos_inscritos') {
            try {
                let resp10k = await fetch(GOOGLE_CSV_URL_10K + "&t=" + Date.now(), { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                if (!resp10k.ok) {
                    resp10k = await fetch(GOOGLE_CSV_URL_10K_GVIZ + "&t=" + Date.now());
                }
                if (resp10k.ok) {
                    const text = await resp10k.text();
                    const filas = text.split(/\r?\n/).filter(f => f.trim().length > 0);
                    if (filas.length > 1) {
                        const headers = parseCsvLine(filas[0]).map(h => h.toLowerCase());
                        const idxNombre = headers.findIndex(h => h.includes('nombre'));
                        const idxCiudad = headers.findIndex(h => h.includes('ciudad'));
                        const idxEstado = headers.findIndex(h => h.includes('estado'));

                        const capitalizar = (s) => s.toLowerCase().replace(/(^|\s)\S/g, l => l.toUpperCase());
                        const vistos = new Set();
                        const recientes = [];

                        for (let i = filas.length - 1; i >= 1 && recientes.length < 10; i--) {
                            const col = parseCsvLine(filas[i]);
                            const rawNombre = (idxNombre !== -1 ? col[idxNombre] : '') || '';
                            const limpio = rawNombre.replace(/\s+/g, ' ').trim();
                            // Filtrar nombres raros, vacíos, pruebas o con números/símbolos
                            if (!limpio || limpio.length < 3 || /[0-9@<>]/.test(limpio) || /\b(test|prueba|abono|admin|n\/a)\b/i.test(limpio)) {
                                continue;
                            }
                            const partes = limpio.split(' ').filter(p => p.length >= 2);
                            if (partes.length === 0) continue;

                            const primerNombre = capitalizar(partes[0]);
                            const inicial = partes.length > 1 ? ` ${partes[partes.length - 1][0].toUpperCase()}.` : '';
                            const nombrePublico = `${primerNombre}${inicial}`;
                            if (vistos.has(nombrePublico.toLowerCase())) continue;
                            vistos.add(nombrePublico.toLowerCase());

                            const rawCiudad = (idxCiudad !== -1 ? col[idxCiudad] : '') || '';
                            const rawEstado = (idxEstado !== -1 ? col[idxEstado] : '') || '';
                            let ubicacion = 'Venezuela';
                            if (rawCiudad && rawEstado && rawCiudad.toUpperCase() !== 'N/A' && rawEstado.toUpperCase() !== 'N/A') {
                                ubicacion = `${capitalizar(rawCiudad.trim())}, ${capitalizar(rawEstado.trim())}`;
                            } else if (rawEstado && rawEstado.toUpperCase() !== 'N/A') {
                                ubicacion = capitalizar(rawEstado.trim());
                            } else if (rawCiudad && rawCiudad.toUpperCase() !== 'N/A') {
                                ubicacion = capitalizar(rawCiudad.trim());
                            }

                            recientes.push({ atleta: nombrePublico, ubicacion });
                        }

                        return res.status(200).json({ recientes });
                    }
                }
            } catch (e) {}
            return res.status(200).json({ recientes: [] });
        }

        if (!ciRaw || ciRaw.trim().length === 0) {
            return res.status(400).json({ error: 'Cédula o dorsal requerido' });
        }

        const queryTerm = ciRaw.replace(/\D/g, '').trim();
        const dorsalQueryPad = queryTerm.padStart(3, '0');

        let registrosAtleta = [];

        // Función para normalizar nombres conocidos (ej: corrección de errores ortográficos en hojas históricas)
        const normalizarNombre = (nombre, ciAtleta, dorsalAtleta) => {
            if (!nombre) return 'Atleta';
            let nom = nombre.trim();
            // Corrección específica para Carlos Antonio Natera Canelo (dorsal 070 / CI 19503931)
            if (ciAtleta === '19503931' || dorsalAtleta === '070' || nom.toUpperCase().includes('CARLOS ANTONIO NATER')) {
                return 'CARLOS ANTONIO NATERA CANELO';
            }
            return nom;
        };

        // 0. Consultar 1ra o 2da Edición 5K (Hoja histórica + Tienda Medallas M1/M2 + Combos 3ra)
        if (edicion === '1ra' || edicion === '2da') {
            const gidHist = (edicion === '1ra') ? '0' : '368824798';
            const carreraLabel = (edicion === '1ra') ? '1ra Edición 5K' : '2da Edición 5K';

            // A) Buscar en la hoja original de 1ra o 2da Edición
            try {
                let respHist = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${gidHist}&t=${Date.now()}`, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                if (!respHist.ok) {
                    respHist = await fetch(`${CSV_BASE}gid=${gidHist}&t=${Date.now()}`);
                }
                if (respHist.ok) {
                    const csvH = await respHist.text();
                    const filasH = csvH.split(/\r?\n/).filter(f => f.trim().length > 0);
                    if (filasH.length > 1) {
                        const hH = parseCsv(filasH[0]).map(h => h.toLowerCase());
                        const idxDorsal = hH.findIndex(h => h.includes('dorsal')) !== -1 ? hH.findIndex(h => h.includes('dorsal')) : 0;
                        const idxCI = hH.findIndex(h => h.includes('cedula') || h.includes('ci')) !== -1 ? hH.findIndex(h => h.includes('cedula') || h.includes('ci')) : 1;
                        const idxNombre = hH.findIndex(h => h.includes('nombre')) !== -1 ? hH.findIndex(h => h.includes('nombre')) : 2;
                        const idxGen = hH.findIndex(h => h.includes('genero') || h.includes('sexo'));

                        for (let i = 1; i < filasH.length; i++) {
                            const col = parseCsv(filasH[i]);
                            const filaCI = col[idxCI] ? col[idxCI].replace(/\D/g, '').trim() : '';
                            const filaDorsal = col[idxDorsal] ? col[idxDorsal].replace(/\D/g, '').trim() : '';
                            const dNum = filaDorsal ? filaDorsal.padStart(3, '0') : 'S/N';

                            const coincide = (filaCI && filaCI === queryTerm) || (filaDorsal && (filaDorsal === queryTerm || dNum === dorsalQueryPad));
                            if (coincide) {
                                const rawGen = idxGen !== -1 && col[idxGen] ? col[idxGen].trim() : '';
                                let genFinal = rawGen.toUpperCase().startsWith('F') ? 'FEMENINO' : (rawGen.toUpperCase().startsWith('M') ? 'MASCULINO' : '');
                                registrosAtleta.push({
                                    dorsal: dNum,
                                    nombre: normalizarNombre(col[idxNombre], filaCI, dNum),
                                    tel: '',
                                    carrera: carreraLabel,
                                    edicion: edicion,
                                    saldoNum: 0,
                                    saldoRaw: "SOLVENTE",
                                    esSolvente: true,
                                    textil: '',
                                    reserva: '',
                                    genero: genFinal
                                });
                            }
                        }
                    }
                }
            } catch (e) {}

            // B) Buscar en Tienda_Medallas (atletas que adquirieron M1 o M2 conmemorativa)
            if (registrosAtleta.length === 0) {
                try {
                    let respTienda = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=2019500245&t=${Date.now()}`, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                    if (!respTienda.ok) {
                        respTienda = await fetch(`${CSV_BASE}gid=2019500245&t=${Date.now()}`);
                    }
                    if (respTienda.ok) {
                        const csvT = await respTienda.text();
                        const filasT = csvT.split(/\r?\n/).filter(f => f.trim().length > 0);
                        if (filasT.length > 1) {
                            const hT = parseCsv(filasT[0]).map(h => h.toLowerCase());
                            const idxCI = hT.findIndex(h => h.includes('cedula') || h.includes('ci'));
                            const idxDorsal = hT.findIndex(h => h.includes('dorsal'));
                            const idxNombre = hT.findIndex(h => h.includes('nombre'));
                            const idxM1 = hT.findIndex(h => h === 'm1' || h.includes('m1'));
                            const idxM2 = hT.findIndex(h => h === 'm2' || h.includes('m2'));

                            for (let i = 1; i < filasT.length; i++) {
                                const col = parseCsv(filasT[i]);
                                const filaCI = (idxCI !== -1 && col[idxCI]) ? col[idxCI].replace(/\D/g, '').trim() : '';
                                const filaDorsal = (idxDorsal !== -1 && col[idxDorsal]) ? col[idxDorsal].replace(/\D/g, '').trim() : '';
                                const dNum = filaDorsal ? filaDorsal.padStart(3, '0') : 'S/N';
                                const cantMed = edicion === '1ra' ? Number(col[idxM1] || 0) : Number(col[idxM2] || 0);

                                const coincide = (filaCI && filaCI === queryTerm) || (filaDorsal && (filaDorsal === queryTerm || dNum === dorsalQueryPad));
                                if (coincide && cantMed > 0) {
                                    registrosAtleta.push({
                                        dorsal: dNum,
                                        nombre: normalizarNombre(col[idxNombre], filaCI, dNum),
                                        tel: '',
                                        carrera: carreraLabel,
                                        edicion: edicion,
                                        saldoNum: 0,
                                        saldoRaw: "SOLVENTE",
                                        esSolvente: true,
                                        textil: '',
                                        reserva: '',
                                        genero: ''
                                    });
                                }
                            }
                        }
                    }
                } catch (e) {}
            }

            // C) Si el registro encontrado no tenía columna de Género (ej. 2da Edición o Tienda), resolver género desde 1ra Edición o Evidencias_3ra
            if (registrosAtleta.length > 0 && !registrosAtleta[0].genero) {
                try {
                    const respGen = await fetch(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=0&t=${Date.now()}`, { headers: { 'User-Agent': 'Vercel-Serverless-Fetcher' } });
                    if (respGen.ok) {
                        const filasG = (await respGen.text()).split(/\r?\n/).filter(f => f.trim().length > 0);
                        for (let g = 1; g < filasG.length; g++) {
                            const cG = parseCsv(filasG[g]);
                            const ciG = (cG[3] || '').replace(/\D/g, '').trim();
                            const dorG = (cG[0] || '').replace(/\D/g, '').padStart(3, '0');
                            if ((ciG && ciG === queryTerm) || (dorG && dorG === registrosAtleta[0].dorsal)) {
                                const gStr = (cG[4] || '').trim().toUpperCase();
                                if (gStr.startsWith('F') || gStr.startsWith('M')) {
                                    registrosAtleta[0].genero = gStr.startsWith('F') ? 'FEMENINO' : 'MASCULINO';
                                    break;
                                }
                            }
                        }
                    }
                } catch (e) {}
            }
        }

        // 1. Consultar 3ra Edición 5K (si no se filtró por otra edición)
        if (!edicion || edicion === '3ra') {
            try {
                const resp3ra = await fetch(GOOGLE_CSV_URL_3RA + "&t=" + Date.now());
                if (resp3ra.ok) {
                    const csv3 = await resp3ra.text();
                    const filas3 = csv3.split(/\r?\n/).filter(f => f.trim().length > 0);
                    if (filas3.length > 1) {
                        const h3 = parseCsv(filas3[0]).map(h => h.toLowerCase());
                        const idxDorsal = 0;
                        const idxCI = h3.findIndex(h => h.includes('cedula') || h.includes('ci')) !== -1 ? h3.findIndex(h => h.includes('cedula') || h.includes('ci')) : 1;
                        const idxNombre = h3.findIndex(h => h.includes('nombre')) !== -1 ? h3.findIndex(h => h.includes('nombre')) : 2;
                        const idxTel = h3.findIndex(h => h.includes('telefono') || h.includes('tlf')) !== -1 ? h3.findIndex(h => h.includes('telefono') || h.includes('tlf')) : 3;
                        const idxGen3 = h3.findIndex(h => h.includes('genero') || h.includes('sexo'));
                        const idxSaldo3 = h3.findIndex(h => h.includes('saldopendiente') || h.includes('saldo'));

                        for (let i = 1; i < filas3.length; i++) {
                            const col = parseCsv(filas3[i]);
                            const filaCI = col[idxCI] ? col[idxCI].replace(/\D/g, '').trim() : '';
                            const filaDorsal = col[idxDorsal] ? col[idxDorsal].replace(/\D/g, '').trim() : '';
                            const filaTel = col[idxTel] ? col[idxTel].replace(/\D/g, '').trim() : '';
                            const dNum = filaDorsal ? filaDorsal.padStart(3, '0') : 'S/N';

                            const coincideCI = filaCI && filaCI === queryTerm;
                            const coincideDorsal = filaDorsal && (filaDorsal === queryTerm || dNum === dorsalQueryPad);
                            const coincideTel = filaTel && queryTerm.length >= 7 && (
                                filaTel === queryTerm ||
                                filaTel.endsWith(queryTerm) ||
                                queryTerm.endsWith(filaTel) ||
                                (filaTel.length >= 7 && queryTerm.length >= 7 && filaTel.slice(-7) === queryTerm.slice(-7))
                            );

                            const coincide = coincideCI || coincideDorsal || coincideTel;

                            if (coincide) {
                                if (telFiltro && telFiltro.length >= 4) {
                                    const ultimos4Usuario = telFiltro.slice(-4);
                                    const ultimos4Fila = filaTel.slice(-4);
                                    if (ultimos4Fila && ultimos4Usuario !== ultimos4Fila) {
                                        continue;
                                    }
                                }

                                const rawGen = idxGen3 !== -1 && col[idxGen3] ? col[idxGen3].trim() : '';
                                let genFinal = '';
                                if (rawGen.toUpperCase().startsWith('F')) genFinal = 'FEMENINO';
                                else if (rawGen.toUpperCase().startsWith('M')) genFinal = 'MASCULINO';

                                const valorSaldoRaw = String((idxSaldo3 !== -1 && col[idxSaldo3]) ? col[idxSaldo3] : 'SOLVENTE').trim();
                                const valUpper = valorSaldoRaw.toUpperCase();
                                const esSolv = valUpper === 'SOLVENTE' || valUpper === '0' || valUpper === '0.00' || valUpper === '$0' || valUpper === '$0.00' || valUpper === '';
                                const valorNormalizado = valorSaldoRaw.replace(',', '.').replace(/[^0-9.]/g, '');
                                const montoNum = esSolv ? 0 : (parseFloat(valorNormalizado) || 0);

                                registrosAtleta.push({
                                    dorsal: dNum,
                                    nombre: normalizarNombre(col[idxNombre], filaCI, dNum),
                                    tel: filaTel ? (filaTel.slice(0, 4) + '***' + filaTel.slice(-3)) : '',
                                    telReal: filaTel || '',
                                    carrera: "3ra Edición 5K",
                                    edicion: "3ra",
                                    saldoNum: montoNum,
                                    saldoRaw: valorSaldoRaw || "SOLVENTE",
                                    esSolvente: esSolv || montoNum <= 0,
                                    textil: '',
                                    reserva: '',
                                    genero: genFinal
                                });
                            }
                        }
                    }
                }
            } catch(e) {}
        }

        // 2. Consultar 4ta Edición 5K (si no se filtró por otra edición)
        if (!edicion || edicion === '4ta') {
            try {
                const resp4ta = await fetch(GOOGLE_CSV_URL_4TA + "&t=" + Date.now());
                if (resp4ta.ok) {
                    const csv4 = await resp4ta.text();
                    const filas4 = csv4.split(/\r?\n/).filter(f => f.trim().length > 0);
                    if (filas4.length > 1) {
                        const h4 = parseCsv(filas4[0]).map(h => h.toLowerCase());
                        const idxDorsal = 0;
                        const idxCI = h4.findIndex(h => h.includes('cedula') || h.includes('ci')) !== -1 ? h4.findIndex(h => h.includes('cedula') || h.includes('ci')) : 1;
                        const idxNombre = h4.findIndex(h => h.includes('nombre')) !== -1 ? h4.findIndex(h => h.includes('nombre')) : 2;
                        const idxTel = h4.findIndex(h => h.includes('telefono') || h.includes('tlf')) !== -1 ? h4.findIndex(h => h.includes('telefono') || h.includes('tlf')) : 3;
                        const idxGen4 = h4.findIndex(h => h.includes('genero') || h.includes('sexo'));
                        const idxSaldo4 = h4.findIndex(h => h.includes('saldopendiente') || h.includes('saldo'));

                        for (let i = 1; i < filas4.length; i++) {
                            const col = parseCsv(filas4[i]);
                            const filaCI = col[idxCI] ? col[idxCI].replace(/\D/g, '').trim() : '';
                            const filaDorsal = col[idxDorsal] ? col[idxDorsal].replace(/\D/g, '').trim() : '';
                            const filaTel = col[idxTel] ? col[idxTel].replace(/\D/g, '').trim() : '';
                            const dNum = filaDorsal ? filaDorsal.padStart(3, '0') : 'S/N';

                            const coincideCI = filaCI && filaCI === queryTerm;
                            const coincideDorsal = filaDorsal && (filaDorsal === queryTerm || dNum === dorsalQueryPad);
                            const coincideTel = filaTel && queryTerm.length >= 7 && (
                                filaTel === queryTerm ||
                                filaTel.endsWith(queryTerm) ||
                                queryTerm.endsWith(filaTel) ||
                                (filaTel.length >= 7 && queryTerm.length >= 7 && filaTel.slice(-7) === queryTerm.slice(-7))
                            );

                            const coincide = coincideCI || coincideDorsal || coincideTel;

                            if (coincide) {
                                if (telFiltro && telFiltro.length >= 4) {
                                    const ultimos4Usuario = telFiltro.slice(-4);
                                    const ultimos4Fila = filaTel.slice(-4);
                                    if (ultimos4Fila && ultimos4Usuario !== ultimos4Fila) {
                                        continue;
                                    }
                                }

                                const rawGen = idxGen4 !== -1 && col[idxGen4] ? col[idxGen4].trim() : '';
                                let genFinal = '';
                                if (rawGen.toUpperCase().startsWith('F')) genFinal = 'FEMENINO';
                                else if (rawGen.toUpperCase().startsWith('M')) genFinal = 'MASCULINO';

                                const valorSaldoRaw = String((idxSaldo4 !== -1 && col[idxSaldo4]) ? col[idxSaldo4] : 'SOLVENTE').trim();
                                const valUpper = valorSaldoRaw.toUpperCase();
                                const esSolv = valUpper === 'SOLVENTE' || valUpper === '0' || valUpper === '0.00' || valUpper === '$0' || valUpper === '$0.00' || valUpper === '';
                                const valorNormalizado = valorSaldoRaw.replace(',', '.').replace(/[^0-9.]/g, '');
                                const montoNum = esSolv ? 0 : (parseFloat(valorNormalizado) || 0);

                                registrosAtleta.push({
                                    dorsal: dNum,
                                    nombre: normalizarNombre(col[idxNombre], filaCI, dNum),
                                    tel: filaTel ? (filaTel.slice(0, 4) + '***' + filaTel.slice(-3)) : '',
                                    telReal: filaTel || '',
                                    carrera: "4ta Edición 5K",
                                    edicion: "4ta",
                                    saldoNum: montoNum,
                                    saldoRaw: valorSaldoRaw || "SOLVENTE",
                                    esSolvente: esSolv || montoNum <= 0,
                                    textil: '',
                                    reserva: '',
                                    genero: genFinal
                                });
                            }
                        }
                    }
                }
            } catch(e) {}
        }

        // 3. Consultar Edición 10K / General (si no se filtró estrictamente por 3ra o 4ta 5K)
        if (!edicion || edicion === '10k' || edicion === '10K') {
            try {
                let response = await fetch(GOOGLE_CSV_URL_10K + "&t=" + Date.now(), {
                    headers: { 'User-Agent': 'Vercel-Serverless-Atleta-Fetcher' }
                });
                if (!response.ok) {
                    response = await fetch(GOOGLE_CSV_URL_10K_GVIZ + "&t=" + Date.now());
                }

                if (response.ok) {
                    const csvText = await response.text();
                    const filas = csvText.split(/\r?\n/).filter(f => f.trim().length > 0);
                    if (filas.length > 1) {
                        const headers = parseCsv(filas[0]).map(h => h.toLowerCase());
                        const idxDorsal = 0;
                        const idxCI = headers.findIndex(h => h.includes('cedula') || h.includes('ci'));
                        const idxNombre = headers.findIndex(h => h.includes('nombre'));
                        const idxTel = headers.findIndex(h => h.includes('telefono') || h.includes('tlf'));
                        const idxCarrera = headers.findIndex(h => h.includes('carrera'));
                        const idxSaldo = headers.findIndex(h => h.includes('saldopendiente') || h.includes('saldo'));
                        const idxTextil = headers.findIndex(h => h.includes('textil'));
                        const idxFranelaExtra = headers.findIndex(h => h.includes('franelaextra') || h.includes('extra'));
                        const idxTotal = headers.findIndex(h => h.includes('total'));
                        const idxReserva = headers.findIndex(h => h.includes('reserva'));
                        const idxGeneroAtleta = headers.findIndex(h => h.includes('genero') || h.includes('sexo'));
                        const idxEstado = headers.findIndex(h => h.includes('estado'));
                        const idxCiudad = headers.findIndex(h => h.includes('ciudad'));
                        const idxAgencia = headers.findIndex(h => h.includes('agencia'));
                        const idxDireccion = headers.findIndex(h => h.includes('direccion') || h.includes('dirección'));

                        let registros10KMap = new Map();

                        for (let i = 1; i < filas.length; i++) {
                            const col = parseCsv(filas[i]);
                            const filaCI = col[idxCI] ? col[idxCI].replace(/\D/g, '').trim() : '';
                            const filaDorsal = col[idxDorsal] ? col[idxDorsal].replace(/\D/g, '').trim() : '';
                            const filaTel = col[idxTel] ? col[idxTel].replace(/\D/g, '').trim() : '';
                            const dNum = filaDorsal ? filaDorsal.padStart(3, '0') : 'S/N';

                            const coincideCI = filaCI && filaCI === queryTerm;
                            const coincideDorsal = filaDorsal && (filaDorsal === queryTerm || dNum === dorsalQueryPad);
                            const coincideTel = filaTel && queryTerm.length >= 7 && (
                                filaTel === queryTerm ||
                                filaTel.endsWith(queryTerm) ||
                                queryTerm.endsWith(filaTel) ||
                                (filaTel.length >= 7 && queryTerm.length >= 7 && filaTel.slice(-7) === queryTerm.slice(-7))
                            );

                            if (coincideCI || coincideDorsal || coincideTel) {
                                if (telFiltro && telFiltro.length >= 4) {
                                    const ultimos4Usuario = telFiltro.slice(-4);
                                    const ultimos4Fila = filaTel.slice(-4);
                                    if (ultimos4Fila && ultimos4Usuario !== ultimos4Fila) {
                                        continue;
                                    }
                                }

                                let carreraNombre = "Edición Especial 10K";
                                if (idxCarrera !== -1 && col[idxCarrera]) {
                                    const cVal = col[idxCarrera].trim().toUpperCase();
                                    if (cVal === 'ABONO' || cVal === '10K') {
                                        carreraNombre = "Edición Especial 10K";
                                    } else {
                                        carreraNombre = col[idxCarrera];
                                    }
                                } else if (col[idxTextil] && (col[idxTextil].includes('Franela') || col[idxTextil].includes('Solo Medalla') || col[idxTextil].includes('Franelilla'))) {
                                    carreraNombre = "Edición Especial 10K";
                                } else if (col[idxTotal] && (col[idxTotal].includes('10') || col[idxTotal].includes('16')) && (!col[idxReserva] || !col[idxReserva].toUpperCase().includes('SI'))) {
                                    carreraNombre = col[idxTotal].includes('16') ? "Combo Dúo 5K (3ra + 4ta)" : "3ra Edición 5K";
                                }

                                const valorSaldoRaw = String((idxSaldo !== -1 ? col[idxSaldo] : col[13]) || '').trim();
                                const valUpper = valorSaldoRaw.toUpperCase();
                                const esSolv = valUpper === 'SOLVENTE' || valUpper === '0' || valUpper === '0.00' || valUpper === '$0' || valUpper === '$0.00' || valUpper === '';
                                const valorNormalizado = valorSaldoRaw.replace(',', '.').replace(/[^0-9.]/g, '');
                                const montoNum = esSolv ? 0 : (parseFloat(valorNormalizado) || 0);

                                const rawGen = (idxGeneroAtleta !== -1 ? col[idxGeneroAtleta] : '') || '';
                                const generoFormateado = rawGen.toUpperCase().startsWith('F') ? 'FEMENINO' : 'MASCULINO';

                                const keyCarrera = carreraNombre.includes('10K') ? '10K' : carreraNombre;
                                const prev = registros10KMap.get(keyCarrera);

                                const dFormateado = (col[idxDorsal] && col[idxDorsal] !== 'ABONO') ? String(col[idxDorsal]).replace(/\D/g, '').padStart(3, '0') : (prev ? prev.dorsal : 'S/N');
                                const nombreFormateado = normalizarNombre(col[idxNombre], filaCI, dFormateado);

                                const rawTextil = (idxTextil !== -1 && col[idxTextil] && col[idxTextil] !== 'N/A') ? col[idxTextil].trim() : '';
                                const rawExtra = (idxFranelaExtra !== -1 && col[idxFranelaExtra]) ? col[idxFranelaExtra].trim() : '';
                                const tieneExtra = rawExtra && rawExtra.toLowerCase() !== 'no' && rawExtra.toLowerCase() !== 'n/a';
                                const textilCombinado = rawTextil
                                    ? (tieneExtra ? `${rawTextil} + Adicional: ${rawExtra}` : rawTextil)
                                    : (tieneExtra ? `Adicional: ${rawExtra}` : (prev ? prev.textil : ''));

                                const nuevoReg = {
                                    dorsal: dFormateado,
                                    nombre: nombreFormateado,
                                    tel: filaTel ? (filaTel.slice(0, 4) + '***' + filaTel.slice(-3)) : (prev ? prev.tel : ''),
                                    telReal: filaTel || (prev ? (prev.telReal || '') : ''),
                                    carrera: carreraNombre,
                                    edicion: "10k",
                                    saldoNum: montoNum,
                                    saldoRaw: valorSaldoRaw,
                                    esSolvente: esSolv || montoNum <= 0,
                                    textil: textilCombinado,
                                    reserva: (idxReserva !== -1 && col[idxReserva] && col[idxReserva] !== 'NO') ? col[idxReserva] : (prev ? prev.reserva : ''),
                                    genero: (rawGen && rawGen !== 'N/A') ? generoFormateado : (prev ? prev.genero : 'MASCULINO'),
                                    estado: (idxEstado !== -1 && col[idxEstado]) ? col[idxEstado].trim() : (prev ? prev.estado : ''),
                                    ciudad: (idxCiudad !== -1 && col[idxCiudad]) ? col[idxCiudad].trim() : (prev ? prev.ciudad : ''),
                                    agencia: (idxAgencia !== -1 && col[idxAgencia]) ? col[idxAgencia].trim() : (prev ? prev.agencia : ''),
                                    direccion: (idxDireccion !== -1 && col[idxDireccion]) ? col[idxDireccion].trim() : (prev ? prev.direccion : '')
                                };

                                registros10KMap.set(keyCarrera, nuevoReg);
                            }
                        }

                        for (const reg of registros10KMap.values()) {
                            registrosAtleta.push(reg);
                        }
                    }
                }
            } catch(e) {}
        }

        return res.status(200).json({
            encontrado: registrosAtleta.length > 0,
            totalRegistros: registrosAtleta.length,
            registros: registrosAtleta
        });

    } catch (err) {
        return res.status(500).json({ error: 'Error interno en la consulta', detalle: err.message });
    }
}
